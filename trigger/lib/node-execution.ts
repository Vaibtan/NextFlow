import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * Database-side helpers for the NodeExecution row lifecycle. The atomic
 * primitives (`claimNodeExecution`, `claimSkip`) use raw SQL because
 * Prisma's higher-level operations don't express conditional UPDATEs
 * with RETURNING — and atomicity is the entire point per design §1.
 */

/**
 * Atomic claim: only the task that observes status='pending' wins. Returns
 * the row id when this caller is the winner; null when another peer task
 * already claimed it. The caller MUST treat null as "I lost; do nothing
 * for this node."
 */
export async function claimNodeExecution(
  runId: string,
  nodeId: string,
  triggerRunId?: string,
): Promise<string | null> {
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    UPDATE "NodeExecution"
    SET status = 'running',
        "startedAt" = NOW(),
        "triggerRunId" = ${triggerRunId ?? null}
    WHERE "runId" = ${runId}
      AND "nodeId" = ${nodeId}
      AND status = 'pending'
    RETURNING id
  `;
  return rows[0]?.id ?? null;
}

export async function setExecutionTriggerRunId(
  runId: string,
  nodeId: string,
  triggerRunId: string,
): Promise<void> {
  await db.nodeExecution.update({
    where: { runId_nodeId: { runId, nodeId } },
    data: { triggerRunId },
  });
}

/** Marks a successful execution + caches the output on NodeState.lastOutput. */
export async function succeedExecution(args: {
  runId: string;
  workflowId: string;
  nodeId: string;
  output: Prisma.InputJsonValue;
  inputs: Prisma.InputJsonValue;
}): Promise<void> {
  const { runId, workflowId, nodeId, output, inputs } = args;
  await db.nodeExecution.update({
    where: { runId_nodeId: { runId, nodeId } },
    data: {
      status: "success",
      output,
      inputs,
      finishedAt: new Date(),
    },
  });
  // durationMs computed via raw query for accuracy (started/finished use NOW()).
  await db.$executeRaw`
    UPDATE "NodeExecution"
    SET "durationMs" = (EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) * 1000)::int
    WHERE "runId" = ${runId} AND "nodeId" = ${nodeId}
  `;
  await db.nodeState.upsert({
    where: { workflowId_nodeId: { workflowId, nodeId } },
    create: {
      workflowId,
      nodeId,
      lastOutput: output,
      lastRunStatus: "success",
      lastRunAt: new Date(),
    },
    update: {
      lastOutput: output,
      lastRunStatus: "success",
      lastRunAt: new Date(),
    },
  });
}

export async function failExecution(args: {
  runId: string;
  workflowId: string;
  nodeId: string;
  error: { code: string; message: string; stack?: string };
  inputs?: Prisma.InputJsonValue;
}): Promise<void> {
  const { runId, workflowId, nodeId, error, inputs } = args;
  await db.nodeExecution.update({
    where: { runId_nodeId: { runId, nodeId } },
    data: {
      status: "failed",
      error: error as unknown as Prisma.InputJsonValue,
      finishedAt: new Date(),
      ...(inputs !== undefined ? { inputs } : {}),
    },
  });
  await db.$executeRaw`
    UPDATE "NodeExecution"
    SET "durationMs" = (EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) * 1000)::int
    WHERE "runId" = ${runId} AND "nodeId" = ${nodeId}
  `;
  await db.nodeState.upsert({
    where: { workflowId_nodeId: { workflowId, nodeId } },
    create: {
      workflowId,
      nodeId,
      lastRunStatus: "failed",
      lastRunAt: new Date(),
    },
    update: { lastRunStatus: "failed", lastRunAt: new Date() },
  });
}

/**
 * Atomic skip — only the task that observes status='pending' transitions
 * the row to 'skipped'. Returns true on success (the caller "won" the
 * skip race), false if the row was already running/terminal.
 */
export async function claimSkip(
  runId: string,
  nodeId: string,
  reason: string,
): Promise<boolean> {
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    UPDATE "NodeExecution"
    SET status = 'skipped',
        error = ${JSON.stringify({
          code: "UPSTREAM_FAILED",
          message: reason,
        })}::jsonb,
        "finishedAt" = NOW()
    WHERE "runId" = ${runId} AND "nodeId" = ${nodeId} AND status = 'pending'
    RETURNING id
  `;
  return rows.length > 0;
}

/**
 * SQL sweep used by the cancel API: marks ANY remaining pending OR running
 * NodeExecution rows for this run as failed/CANCELLED (Slice 8).
 */
export async function sweepActiveExecutions(runId: string): Promise<number> {
  const result = await db.$executeRaw`
    UPDATE "NodeExecution"
    SET status = 'failed',
        error = ${JSON.stringify({
          code: "CANCELLED",
          message: "Run cancelled",
        })}::jsonb,
        "finishedAt" = NOW(),
        "durationMs" = COALESCE(
          (EXTRACT(EPOCH FROM (NOW() - "startedAt")) * 1000)::int,
          0
        )
    WHERE "runId" = ${runId} AND status IN ('pending', 'running')
  `;
  return Number(result);
}
