import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * GET /api/runs/:id — full run detail with every NodeExecution row,
 * loaded on demand when a history-sidebar row is expanded.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");
  const { id } = await ctx.params;

  return safeHandle(async () => {
    const run = await db.run.findFirst({
      where: { id, userId },
      select: {
        id: true,
        workflowId: true,
        scope: true,
        status: true,
        error: true,
        triggerRunId: true,
        startedAt: true,
        finishedAt: true,
        durationMs: true,
        executions: {
          select: {
            id: true,
            nodeId: true,
            nodeSnapshot: true,
            inputs: true,
            output: true,
            status: true,
            error: true,
            triggerRunId: true,
            startedAt: true,
            finishedAt: true,
            durationMs: true,
          },
        },
      },
    });
    if (!run) return apiError("NOT_FOUND", "Run not found");
    return NextResponse.json({ run });
  });
}
