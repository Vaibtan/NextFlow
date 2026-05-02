import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import { workflowExportSchema } from "@/lib/schemas/workflow-export";
import { remapForImport } from "@/lib/workflow-remap";
import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";

export const dynamic = "force-dynamic";

/**
 * POST /api/workflows/import — validates the uploaded export, regenerates
 * every node id + every RI field id (with a nested map per design §11d),
 * remaps every edge through both maps, and creates a fresh workflow row
 * owned by the calling user.
 */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  return safeHandle(async () => {
    const body: unknown = await req.json();
    const parsed = workflowExportSchema.parse(body);

    const { nodes, edges } = remapForImport({
      nodes: parsed.workflow.nodes as unknown as WorkflowNode[],
      edges: parsed.workflow.edges as unknown as WorkflowEdge[],
    });

    const created = await db.workflow.create({
      data: {
        userId,
        name: `${parsed.workflow.name} (imported)`,
        nodes: nodes as unknown as Prisma.InputJsonValue,
        edges: edges as unknown as Prisma.InputJsonValue,
        viewport: parsed.workflow.viewport as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  });
}
