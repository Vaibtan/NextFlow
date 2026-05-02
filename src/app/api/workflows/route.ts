import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import { buildBlankWorkflow } from "@/lib/blank-workflow";
import { createWorkflowSchema } from "@/lib/schemas/workflow";

export const dynamic = "force-dynamic";

/**
 * GET /api/workflows — list the signed-in user's workflows, newest-edited
 * first. Each row is augmented with `isRunning: boolean` (does any Run
 * currently have status='running'?). The DB-level partial unique index on
 * Run guarantees at most one such row per workflow.
 */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  return safeHandle(async () => {
    const rows = await db.workflow.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        createdAt: true,
        updatedAt: true,
        runs: {
          where: { status: "running" },
          select: { id: true },
          take: 1,
        },
      },
    });

    const workflows = rows.map((w) => ({
      id: w.id,
      name: w.name,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
      isRunning: w.runs.length > 0,
    }));

    return NextResponse.json({ workflows });
  });
}

/**
 * POST /api/workflows — create a new workflow seeded with the blank graph
 * (Request-Inputs + Response). Returns `{ id }` so the client can redirect
 * to /workflows/<id>.
 */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  return safeHandle(async () => {
    const body: unknown = req.headers.get("content-type")?.includes("application/json")
      ? await req.json()
      : {};
    const parsed = createWorkflowSchema.parse(body);

    const blank = buildBlankWorkflow();
    const created = await db.workflow.create({
      data: {
        userId,
        name: parsed.name ?? "Untitled workflow",
        // Cast through unknown — the typed graph is JSON-serializable but
        // doesn't satisfy Prisma's InputJsonValue index-signature constraint.
        nodes: blank.nodes as unknown as Prisma.InputJsonValue,
        edges: blank.edges as unknown as Prisma.InputJsonValue,
        viewport: blank.viewport as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  });
}
