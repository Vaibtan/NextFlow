import type { Prisma } from "@prisma/client";
import { metadata } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db";
import {
  asNodeData,
  type WorkflowEdge,
  type WorkflowNode,
} from "@/lib/types/workflow";
import { succeedExecution } from "./node-execution";

/**
 * Local-only nodes (Request-Inputs, Response) don't run as Trigger.dev
 * worker tasks. The orchestrator handles RI inline at run start; the
 * worker whose output feeds Response handles Response inline in its
 * epilogue. Both publish `metadata.localNodes.<nodeId>` so the canvas
 * Realtime subscription paints a unified live status.
 */

interface LocalSnapshot {
  status: "running" | "success" | "failed";
  output?: unknown;
  durationMs?: number;
  error?: { code: string; message: string };
  [key: string]: unknown;
}

function setLocalNodeMetadata(nodeId: string, snapshot: LocalSnapshot): void {
  // Cast: Trigger.dev's metadata payload is `DeserializedJson`-typed, but
  // `LocalSnapshot` is a JSON-serializable subset. The runtime checks are
  // satisfied because we only ever assign primitives + plain objects.
  metadata.set(
    `localNodes.${nodeId}`,
    snapshot as unknown as Parameters<typeof metadata.set>[1],
  );
}

/**
 * Resolves Request-Inputs at run start. Reads field values from the node
 * data, writes the success row + caches NodeState.lastOutput, and
 * publishes the live snapshot via metadata.
 *
 * Returns the full output payload so the orchestrator can use it when
 * resolving downstream inputs without an extra DB read.
 */
export async function resolveRequestInputsInline(args: {
  runId: string;
  workflowId: string;
  riNode: WorkflowNode;
}): Promise<{ output: { fields: Record<string, unknown> } }> {
  const { runId, workflowId, riNode } = args;
  const start = Date.now();
  setLocalNodeMetadata(riNode.id, { status: "running" });

  const data = asNodeData(riNode.data, "request-inputs");
  const fieldsRecord: Record<string, unknown> = {};
  for (const f of data.fields) {
    fieldsRecord[f.id] = f.value;
  }
  const output = { fields: fieldsRecord };

  await succeedExecution({
    runId,
    workflowId,
    nodeId: riNode.id,
    output: output as unknown as Prisma.InputJsonValue,
    inputs: { _kind: "request-inputs" } as unknown as Prisma.InputJsonValue,
  });

  setLocalNodeMetadata(riNode.id, {
    status: "success",
    output,
    durationMs: Date.now() - start,
  });
  return { output };
}

/**
 * Captures the Response node inline as part of a worker epilogue. The
 * input value (the upstream's output, already resolved) becomes
 * Response's NodeExecution output for history.
 */
export async function captureResponseInline(args: {
  runId: string;
  workflowId: string;
  responseNode: WorkflowNode;
  upstreamValue: unknown;
}): Promise<void> {
  const { runId, workflowId, responseNode, upstreamValue } = args;
  const start = Date.now();
  setLocalNodeMetadata(responseNode.id, { status: "running" });

  const output = { value: upstreamValue };
  await succeedExecution({
    runId,
    workflowId,
    nodeId: responseNode.id,
    output: output as unknown as Prisma.InputJsonValue,
    inputs: {
      result: { source: "live", value: upstreamValue },
    } as unknown as Prisma.InputJsonValue,
  });

  setLocalNodeMetadata(responseNode.id, {
    status: "success",
    output,
    durationMs: Date.now() - start,
  });
}

/**
 * Hydrates the workflow graph + targetedNodeIds for a given Run from the
 * DB. Used by every dispatch site (orchestrator + epilogue) so they all
 * see the same snapshot.
 */
export async function loadRunContext(runId: string): Promise<{
  runId: string;
  workflowId: string;
  scope: { type: string; nodeIds?: string[] };
  targetedNodeIds: Set<string>;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}> {
  const run = await db.run.findUnique({
    where: { id: runId },
    select: {
      id: true,
      workflowId: true,
      scope: true,
      workflow: { select: { nodes: true, edges: true } },
    },
  });
  if (!run) throw new Error(`Run ${runId} not found`);

  const nodes = run.workflow.nodes as unknown as WorkflowNode[];
  const edges = run.workflow.edges as unknown as WorkflowEdge[];
  const scope = run.scope as { type: string; nodeIds?: string[] };

  // Targeted set comes from the existing NodeExecution rows for this run —
  // those are the rows POST /api/runs created. Even simpler than reading
  // from `scope` and re-resolving for `full`.
  const executions = await db.nodeExecution.findMany({
    where: { runId },
    select: { nodeId: true },
  });
  const targetedNodeIds = new Set(executions.map((e) => e.nodeId));

  return { runId, workflowId: run.workflowId, scope, targetedNodeIds, nodes, edges };
}
