import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { apiError, safeHandle } from "@/lib/api-error";
import type { WorkflowExport } from "@/lib/schemas/workflow-export";

export const dynamic = "force-dynamic";

/**
 * GET /api/workflows/:id/export — returns the workflow as a downloadable
 * JSON file (schemaVersion: "1"). Strips userId, runs, and node-state
 * cache; the import endpoint regenerates IDs anyway.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");
  const { id } = await ctx.params;

  return safeHandle(async () => {
    const wf = await db.workflow.findFirst({
      where: { id, userId },
      select: { id: true, name: true, nodes: true, edges: true, viewport: true },
    });
    if (!wf) return apiError("NOT_FOUND", "Workflow not found");

    const payload: WorkflowExport = {
      schemaVersion: "1",
      workflow: {
        name: wf.name,
        nodes: wf.nodes as unknown as WorkflowExport["workflow"]["nodes"],
        edges: wf.edges as unknown as WorkflowExport["workflow"]["edges"],
        viewport: wf.viewport as unknown as WorkflowExport["workflow"]["viewport"],
      },
    };

    const filename = `${wf.name.replace(/[^a-zA-Z0-9._-]+/g, "-")}.nextflow.json`;
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="${filename}"`,
      },
    });
  });
}
