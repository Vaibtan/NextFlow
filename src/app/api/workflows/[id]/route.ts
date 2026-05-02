import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import { patchWorkflowSchema } from "@/lib/schemas/workflow";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/workflows/:id — full read for the canvas RSC. Returns the
 * workflow shape + every NodeState (cached `lastOutput` per node).
 */
export async function GET(_req: Request, { params }: RouteContext) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  const { id } = await params;

  return safeHandle(async () => {
    const wf = await db.workflow.findFirst({
      where: { id, userId },
      include: { states: true },
    });
    if (!wf) return apiError("NOT_FOUND", "Workflow not found");
    return NextResponse.json({ workflow: wf });
  });
}

/**
 * PATCH /api/workflows/:id — used for both inline rename AND canvas
 * autosave (whole-document write). Any subset of name/nodes/edges/viewport
 * may be supplied. Returns `{ ok: true, updatedAt }`.
 */
export async function PATCH(req: Request, { params }: RouteContext) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  const { id } = await params;

  return safeHandle(async () => {
    const body: unknown = await req.json();
    const parsed = patchWorkflowSchema.parse(body);

    const owned = await db.workflow.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!owned) return apiError("NOT_FOUND", "Workflow not found");

    const updated = await db.workflow.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.nodes !== undefined
          ? { nodes: parsed.nodes as unknown as Prisma.InputJsonValue }
          : {}),
        ...(parsed.edges !== undefined
          ? { edges: parsed.edges as unknown as Prisma.InputJsonValue }
          : {}),
        ...(parsed.viewport !== undefined
          ? { viewport: parsed.viewport as unknown as Prisma.InputJsonValue }
          : {}),
      },
      select: { updatedAt: true },
    });

    return NextResponse.json({ ok: true, updatedAt: updated.updatedAt });
  });
}

/**
 * DELETE /api/workflows/:id — cascading delete (Workflow → NodeState, Run,
 * NodeExecution all cascade per Prisma `onDelete: Cascade`).
 */
export async function DELETE(_req: Request, { params }: RouteContext) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  const { id } = await params;

  return safeHandle(async () => {
    const owned = await db.workflow.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!owned) return apiError("NOT_FOUND", "Workflow not found");

    await db.workflow.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  });
}
