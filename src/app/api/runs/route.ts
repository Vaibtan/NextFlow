import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { tasks } from "@trigger.dev/sdk/v3";
import type { Prisma } from "@prisma/client";
import { db, isRunLockConflict } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import { createRunSchema, type CreateRunResponse } from "@/lib/schemas/run";
import {
  buildCachedSuccessSet,
  buildTargetedNodeIds,
  preflightRunInputs,
} from "@/lib/run-preflight";
import { mintRunAccessToken } from "../../../../trigger/lib/pat";
import { ORCHESTRATOR_TASK_ID } from "../../../../trigger/lib/task-ids";
import type { OrchestratorPayload } from "../../../../trigger/lib/types";
import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";

export const dynamic = "force-dynamic";

/**
 * POST /api/runs — kick off a run for the given workflow + scope.
 *
 * Per design-decisions §1+§2, the route is responsible for:
 *   1. Auth + ownership
 *   2. Synchronous preflight (422 MISSING_UPSTREAM_OUTPUT before any side effect)
 *   3. Transactional Run + NodeExecution row insert. The run lock comes
 *      from the partial unique index `Run(workflowId) WHERE status='running'`
 *      — a parallel attempt fails with SQLSTATE 23505 (Prisma P2002) which
 *      we catch + return as 409 RUN_ALREADY_IN_FLIGHT.
 *   4. Trigger `executeWorkflow` orchestrator with `["run:<id>", "orchestrator"]`
 *   5. Mint a PAT scoped to the `run:<id>` tag (covers orchestrator + workers)
 *   6. Return `{ runId, accessToken, orchestratorTriggerRunId }`
 */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  return safeHandle(async () => {
    const body: unknown = await req.json();
    const input = createRunSchema.parse(body);

    const workflow = await db.workflow.findFirst({
      where: { id: input.workflowId, userId },
      select: {
        id: true,
        nodes: true,
        edges: true,
        states: { select: { nodeId: true, lastRunStatus: true } },
      },
    });
    if (!workflow) return apiError("NOT_FOUND", "Workflow not found");

    const nodes = workflow.nodes as unknown as WorkflowNode[];
    const edges = workflow.edges as unknown as WorkflowEdge[];

    // Reject runs against a workflow whose RI is missing — design needs
    // at least an RI to anchor input resolution.
    if (!nodes.some((n) => n.type === "request-inputs")) {
      return apiError(
        "VALIDATION_ERROR",
        "Workflow has no Request-Inputs node",
      );
    }

    const targetedNodeIds = buildTargetedNodeIds({ nodes, scope: input.scope });
    if (targetedNodeIds.size === 0) {
      return apiError("VALIDATION_ERROR", "Empty target set");
    }
    // Validate every targeted nodeId actually exists in the workflow.
    const knownIds = new Set(nodes.map((n) => n.id));
    for (const id of targetedNodeIds) {
      if (!knownIds.has(id)) {
        return apiError("VALIDATION_ERROR", `Unknown node id: ${id}`);
      }
    }

    // Preflight required-input reachability.
    const cachedSuccess = buildCachedSuccessSet(workflow.states);
    const pf = preflightRunInputs({
      nodes,
      edges,
      targetedNodeIds,
      cachedSuccessfulNodeIds: cachedSuccess,
    });
    if (!pf.ok) {
      return apiError(
        "MISSING_UPSTREAM_OUTPUT",
        "Some required inputs have no manual, in-scope, or cached value.",
        pf.missing,
      );
    }

    // Snapshot per node so NodeExecution.nodeSnapshot survives later edits.
    const targetedNodes = nodes.filter((n) => targetedNodeIds.has(n.id));

    // INSERT Run + per-node pending NodeExecution rows. The partial unique
    // index enforces "at most one running run per workflow" — we map the
    // unique-violation to a 409 with the in-flight run id.
    let runId: string;
    try {
      runId = await db.$transaction(async (tx) => {
        const run = await tx.run.create({
          data: {
            workflowId: workflow.id,
            userId,
            scope: input.scope as unknown as Prisma.InputJsonValue,
            status: "running",
          },
          select: { id: true },
        });

        await tx.nodeExecution.createMany({
          data: targetedNodes.map((n) => ({
            runId: run.id,
            nodeId: n.id,
            nodeSnapshot: n.data as unknown as Prisma.InputJsonValue,
            inputs: {} as unknown as Prisma.InputJsonValue,
            status: "pending",
          })),
        });

        return run.id;
      });
    } catch (err) {
      if (isRunLockConflict(err)) {
        const existing = await db.run.findFirst({
          where: { workflowId: workflow.id, status: "running" },
          select: { id: true },
        });
        return apiError(
          "RUN_ALREADY_IN_FLIGHT",
          "A run is already in progress for this workflow.",
          { runId: existing?.id ?? null },
        );
      }
      throw err;
    }

    // Trigger the short-lived orchestrator. The DAG drives itself from here.
    const orchestratorPayload: OrchestratorPayload = {
      runId,
      workflowId: workflow.id,
      scope: input.scope,
      targetedNodeIds: [...targetedNodeIds],
    };

    const triggerHandle = await tasks.trigger(
      ORCHESTRATOR_TASK_ID,
      orchestratorPayload,
      { tags: [`run:${runId}`, "orchestrator"] },
    );

    await db.run.update({
      where: { id: runId },
      data: { triggerRunId: triggerHandle.id },
    });

    const accessToken = await mintRunAccessToken(runId);

    const response: CreateRunResponse = {
      runId,
      accessToken,
      orchestratorTriggerRunId: triggerHandle.id,
    };
    return NextResponse.json(response, { status: 201 });
  });
}
