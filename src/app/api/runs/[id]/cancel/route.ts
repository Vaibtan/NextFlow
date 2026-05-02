import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { runs } from "@trigger.dev/sdk/v3";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import { sweepActiveExecutions } from "../../../../../../trigger/lib/node-execution";

export const dynamic = "force-dynamic";

/**
 * POST /api/runs/:id/cancel — cooperative cancellation per design §11b.
 *
 * Steps:
 *   1. Verify ownership
 *   2. Cancel each known Trigger.dev run by id — orchestrator + every
 *      worker whose `triggerRunId` we recorded. We enumerate from our
 *      own DB instead of `runs.list({ tag: ... })` because (a) we own
 *      the source of truth for the run set anyway, (b) `runs.cancel`
 *      reaches a worker even mid-`wait.for(30s)` (Trigger.dev's WAITING
 *      state cancels cooperatively).
 *   3. SQL sweep — mark any still-pending/running NodeExecution rows as
 *      `failed` with `error.code='CANCELLED'`
 *   4. Finalize the Run row to `failed` with `error.code='CANCELLED'`
 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");
  const { id } = await ctx.params;

  return safeHandle(async () => {
    const run = await db.run.findFirst({
      where: { id, userId },
      select: { id: true, status: true, triggerRunId: true },
    });
    if (!run) return apiError("NOT_FOUND", "Run not found");
    if (run.status !== "running") {
      return apiError(
        "CONFLICT",
        `Run is already ${run.status}; nothing to cancel`,
      );
    }

    // Collect every Trigger.dev run id we know about for this run:
    // orchestrator + every worker whose claim recorded a triggerRunId.
    const workerExecutions = await db.nodeExecution.findMany({
      where: {
        runId: id,
        triggerRunId: { not: null },
        status: { in: ["pending", "running"] },
      },
      select: { triggerRunId: true },
    });

    const triggerRunIds = new Set<string>();
    if (run.triggerRunId) triggerRunIds.add(run.triggerRunId);
    for (const exec of workerExecutions) {
      if (exec.triggerRunId) triggerRunIds.add(exec.triggerRunId);
    }

    let cancelledCount = 0;
    for (const triggerRunId of triggerRunIds) {
      try {
        await runs.cancel(triggerRunId);
        cancelledCount++;
      } catch (err) {
        // Run might already be terminal — log + continue.
        console.warn(`[cancel] failed to cancel ${triggerRunId}:`, err);
      }
    }

    // SQL sweep: any remaining pending/running NodeExecution rows → failed/CANCELLED.
    await sweepActiveExecutions(id);

    await db.run.update({
      where: { id },
      data: {
        status: "failed",
        finishedAt: new Date(),
        error: { code: "CANCELLED", message: "Run cancelled by user" },
      },
    });
    await db.$executeRaw`
      UPDATE "Run"
      SET "durationMs" = (EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) * 1000)::int
      WHERE id = ${id}
    `;

    return NextResponse.json({ ok: true, cancelledCount });
  });
}
