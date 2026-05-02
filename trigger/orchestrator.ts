import { task, logger, metadata, tasks } from "@trigger.dev/sdk/v3";
import type { Prisma } from "@prisma/client";
import type { NodeTypeId } from "@/lib/types/workflow";
import { ORCHESTRATOR_TASK_ID, TASK_IDS } from "./lib/task-ids";
import type { OrchestratorPayload, WorkerPayload } from "./lib/types";
import { computeInitialReady } from "./lib/dag";
import {
  loadRunContext,
  resolveRequestInputsInline,
} from "./lib/local-nodes";
import { resolveInputsForNode } from "./lib/input-resolution";
import {
  claimNodeExecution,
  setExecutionTriggerRunId,
} from "./lib/node-execution";
import { db } from "@/lib/db";

/**
 * `executeWorkflow` — the short-lived orchestrator (design-decisions §1).
 * It is responsible only for getting the DAG MOVING:
 *
 *   1. Resolve Request-Inputs inline (write its NodeExecution row + cache
 *      NodeState.lastOutput + publish localNodes metadata).
 *   2. Compute the initial-ready set (targeted nodes whose inbound deps
 *      are now all satisfied — RI just resolved + cached upstream).
 *   3. For each ready node, atomically claim its row and `.trigger()` the
 *      matching worker task with `["run:<runId>", "node:<nodeId>"]` tags.
 *   4. Return.
 *
 * No `triggerAndWait`. No worker barrier. The DAG drives itself from the
 * worker epilogues' `dispatchReadyDependents`.
 */
export const executeWorkflow = task({
  id: ORCHESTRATOR_TASK_ID,
  maxDuration: 60,
  retry: { maxAttempts: 1 },
  run: async (payload: OrchestratorPayload) => {
    metadata.set("status", "running");
    logger.log("Orchestrator starting", {
      runId: payload.runId,
      scope: payload.scope.type,
      targetCount: payload.targetedNodeIds.length,
    });

    const runCtx = await loadRunContext(payload.runId);

    // Resolve Request-Inputs inline if it's targeted.
    const resolved = new Set<string>();
    const ri = runCtx.nodes.find((n) => n.type === "request-inputs");
    if (ri && runCtx.targetedNodeIds.has(ri.id)) {
      const claimed = await claimNodeExecution(runCtx.runId, ri.id);
      // If RI was already claimed by an earlier (rare) orchestrator retry,
      // we still want to proceed — its row is in 'running' or 'success'.
      if (claimed !== null) {
        await resolveRequestInputsInline({
          runId: runCtx.runId,
          workflowId: runCtx.workflowId,
          riNode: ri,
        });
      }
      resolved.add(ri.id);
    }

    const initialReady = computeInitialReady({
      targetedNodeIds: runCtx.targetedNodeIds,
      resolvedNodeIds: resolved,
      edges: runCtx.edges,
    });

    logger.log("Orchestrator dispatching initial-ready set", {
      ready: initialReady,
    });

    for (const nodeId of initialReady) {
      const node = runCtx.nodes.find((n) => n.id === nodeId);
      if (!node || !node.type) continue;
      // Local-only types (Response) shouldn't appear in initial-ready —
      // Response always has at least one upstream. Skip defensively.
      const taskId = TASK_IDS[node.type as NodeTypeId];
      if (!taskId) continue;

      const claimed = await claimNodeExecution(runCtx.runId, nodeId);
      if (!claimed) continue;

      const inputs = await resolveInputsForNode({
        workflowId: runCtx.workflowId,
        runId: runCtx.runId,
        node,
        edges: runCtx.edges,
        nodes: runCtx.nodes,
        targetedNodeIds: runCtx.targetedNodeIds,
      });

      const workerPayload: WorkerPayload = {
        runId: runCtx.runId,
        workflowId: runCtx.workflowId,
        nodeId,
        nodeSnapshot: node.data,
        inputs,
      };

      const handle = await tasks.trigger(taskId, workerPayload, {
        tags: [`run:${runCtx.runId}`, `node:${nodeId}`],
      });
      await setExecutionTriggerRunId(runCtx.runId, nodeId, handle.id);

      // Snapshot the resolved inputs onto the NodeExecution row up front so
      // the history sidebar shows correct provenance even if the worker
      // never gets to write them (e.g., crash before succeedExecution).
      await db.nodeExecution.update({
        where: { runId_nodeId: { runId: runCtx.runId, nodeId } },
        data: { inputs: inputs as unknown as Prisma.InputJsonValue },
      });
    }

    metadata.set("status", "success");
    return { dispatched: initialReady.length };
  },
});
