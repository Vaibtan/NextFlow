import { tasks, metadata } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db";
import type { NodeTypeId, WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";
import { TASK_IDS } from "./task-ids";
import { allInScopeDepsTerminallySucceeded, findDependents } from "./dag";
import { claimNodeExecution, claimSkip, setExecutionTriggerRunId } from "./node-execution";
import { resolveInputsForNode, extractValueFromOutput } from "./input-resolution";
import { captureResponseInline } from "./local-nodes";
import type { WorkerPayload } from "./types";

/**
 * Shared epilogue helper called by every worker on completion. It is the
 * heart of the self-driving DAG (design-decisions §1):
 *
 *   - On success: for each dependent whose deps are now ALL terminal-success,
 *     atomically claim its NodeExecution row and `.trigger()` the right
 *     worker (or, if dependent is local-only Response, capture inline).
 *   - On failure: cascade `skipped` to dependents recursively (atomic claim
 *     with status='pending' → 'skipped').
 *   - After dispatching: try to finalize the Run (only the task that
 *     observes a terminal DAG wins the UPDATE).
 */
export async function dispatchReadyDependents(args: {
  workflowId: string;
  runId: string;
  completedNodeId: string;
  outcome: "success" | "failed";
  nodes: ReadonlyArray<WorkflowNode>;
  edges: ReadonlyArray<WorkflowEdge>;
  targetedNodeIds: ReadonlySet<string>;
}): Promise<void> {
  const { workflowId, runId, completedNodeId, outcome, nodes, edges, targetedNodeIds } = args;

  const dependents = findDependents(completedNodeId, edges).filter((id) =>
    targetedNodeIds.has(id),
  );

  if (outcome === "failed") {
    await cascadeSkipFromFailure({
      runId,
      sourceFailureNodeId: completedNodeId,
      dependents,
      edges,
      targetedNodeIds,
    });
    await finalizeRunIfTerminal(runId);
    return;
  }

  // Success path: dispatch each dependent that's fully-satisfied.
  for (const dependentId of dependents) {
    const ready = await allInScopeDepsTerminallySucceeded({
      runId,
      nodeId: dependentId,
      edges,
      targetedNodeIds,
    });
    if (!ready) continue;

    const dependentNode = nodes.find((n) => n.id === dependentId);
    if (!dependentNode || !dependentNode.type) continue;

    if (dependentNode.type === "response") {
      // Local-only sink: claim, then capture inline as part of THIS
      // worker's epilogue (we already have the upstream output to hand).
      const claimed = await claimNodeExecution(runId, dependentId);
      if (!claimed) continue;
      const upstreamValue = await readUpstreamValueIntoResponse({
        runId,
        completedNodeId,
        responseNode: dependentNode,
        edges,
        nodes,
      });
      await captureResponseInline({
        runId,
        workflowId,
        responseNode: dependentNode,
        upstreamValue,
      });
      continue;
    }

    const claimed = await claimNodeExecution(runId, dependentId);
    if (!claimed) continue;

    const inputs = await resolveInputsForNode({
      workflowId,
      runId,
      node: dependentNode,
      edges,
      nodes,
      targetedNodeIds,
    });

    const taskId = TASK_IDS[dependentNode.type as NodeTypeId];
    if (!taskId) continue;

    const payload: WorkerPayload = {
      runId,
      workflowId,
      nodeId: dependentId,
      nodeSnapshot: dependentNode.data,
      inputs,
    };

    const handle = await tasks.trigger(taskId, payload, {
      tags: [`run:${runId}`, `node:${dependentId}`],
    });
    await setExecutionTriggerRunId(runId, dependentId, handle.id);
  }

  await finalizeRunIfTerminal(runId);
}

/**
 * Recursively skip dependents starting from the just-failed node. The
 * atomic skip means only one cascading task wins each row, so concurrent
 * failures with overlapping descendants don't double-skip.
 *
 * Each successful claim also publishes `localNodes.<id> = { status:
 * "skipped", … }` to the failing task's metadata so the canvas Realtime
 * subscriber paints the cascade in real time (without waiting for a
 * dashboard refresh).
 */
async function cascadeSkipFromFailure(args: {
  runId: string;
  sourceFailureNodeId: string;
  dependents: string[];
  edges: ReadonlyArray<WorkflowEdge>;
  targetedNodeIds: ReadonlySet<string>;
}): Promise<void> {
  const { runId, sourceFailureNodeId, dependents, edges, targetedNodeIds } = args;
  const queue = [...dependents];
  const seen = new Set<string>(dependents);
  while (queue.length > 0) {
    const id = queue.shift();
    if (id === undefined) break;
    const won = await claimSkip(runId, id, `Upstream ${sourceFailureNodeId} failed`);
    if (!won) continue; // already terminal — its own descendants are handled

    metadata.set(
      `localNodes.${id}`,
      {
        status: "skipped",
        error: {
          code: "UPSTREAM_FAILED",
          message: `Upstream ${sourceFailureNodeId} failed`,
        },
      } as unknown as Parameters<typeof metadata.set>[1],
    );

    for (const next of findDependents(id, edges)) {
      if (!targetedNodeIds.has(next)) continue;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
}

/**
 * Final "winner takes all" Run finalization. The UPDATE only succeeds if
 * (a) the Run is still 'running' AND (b) NO NodeExecution rows are in a
 * non-terminal state. Whichever task observes that condition first writes
 * the terminal status; everyone else no-ops.
 */
async function finalizeRunIfTerminal(runId: string): Promise<void> {
  const counts = await db.nodeExecution.groupBy({
    by: ["status"],
    where: { runId },
    _count: { _all: true },
  });
  const remaining = counts.filter(
    (c) => c.status === "pending" || c.status === "running",
  );
  if (remaining.length > 0) return;

  const failed = counts.find((c) => c.status === "failed")?._count._all ?? 0;
  const skipped = counts.find((c) => c.status === "skipped")?._count._all ?? 0;
  const success = counts.find((c) => c.status === "success")?._count._all ?? 0;

  let nextStatus: "success" | "failed" | "partial";
  if (failed === 0 && skipped === 0) nextStatus = "success";
  else if (success === 0) nextStatus = "failed";
  else nextStatus = "partial";

  // Atomic finalization: the WHERE clause guarantees only the first task
  // that observes a terminal DAG actually writes the Run row.
  await db.$executeRaw`
    UPDATE "Run"
    SET status = ${nextStatus},
        "finishedAt" = NOW(),
        "durationMs" = (EXTRACT(EPOCH FROM (NOW() - "startedAt")) * 1000)::int
    WHERE id = ${runId}
      AND status = 'running'
      AND NOT EXISTS (
        SELECT 1 FROM "NodeExecution"
        WHERE "runId" = ${runId} AND status IN ('pending', 'running')
      )
  `;
}

/**
 * For the local-only Response sink: extracts the upstream worker's output
 * value via the source handle. The completed worker has just written its
 * NodeExecution.output, so we read from there.
 */
async function readUpstreamValueIntoResponse(args: {
  runId: string;
  completedNodeId: string;
  responseNode: WorkflowNode;
  edges: ReadonlyArray<WorkflowEdge>;
  nodes: ReadonlyArray<WorkflowNode>;
}): Promise<unknown> {
  const { runId, completedNodeId, responseNode, edges, nodes } = args;
  const edge = edges.find(
    (e) => e.target === responseNode.id && e.source === completedNodeId,
  );
  if (!edge) return null;
  const upstream = nodes.find((n) => n.id === completedNodeId);
  if (!upstream) return null;
  const exec = await db.nodeExecution.findUnique({
    where: { runId_nodeId: { runId, nodeId: completedNodeId } },
    select: { output: true },
  });
  return extractValueFromOutput(exec?.output ?? null, upstream, edge.sourceHandle);
}
