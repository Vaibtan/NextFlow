import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

/**
 * GET /api/workflows/:id/runs?cursor=<runId>
 *
 * Cursor-paginated list (50 per page) of runs for this workflow, newest
 * first. Cursor is a Run id; the next page starts with rows older than
 * that cursor's `startedAt`.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");
  const { id: workflowId } = await ctx.params;

  return safeHandle(async () => {
    const owned = await db.workflow.findFirst({
      where: { id: workflowId, userId },
      select: { id: true },
    });
    if (!owned) return apiError("NOT_FOUND", "Workflow not found");

    const url = new URL(req.url);
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const cursorRow = cursor
      ? await db.run.findFirst({
          where: { id: cursor, workflowId },
          select: { startedAt: true },
        })
      : null;

    const rows = await db.run.findMany({
      where: {
        workflowId,
        ...(cursorRow ? { startedAt: { lt: cursorRow.startedAt } } : {}),
      },
      orderBy: { startedAt: "desc" },
      take: PAGE_SIZE,
      select: {
        id: true,
        scope: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        durationMs: true,
        error: true,
        triggerRunId: true,
      },
    });

    const nextCursor =
      rows.length === PAGE_SIZE ? rows[rows.length - 1]?.id ?? null : null;

    return NextResponse.json({ runs: rows, nextCursor });
  });
}
