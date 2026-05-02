import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { CanvasShell } from "@/components/canvas/CanvasShell";
import { CanvasTopBar } from "@/components/canvas/CanvasTopBar";
import type { WorkflowGraph } from "@/lib/types/workflow";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function WorkflowCanvasPage({ params }: PageProps) {
  const userId = await requireUserId();
  const { id } = await params;

  const workflow = await db.workflow.findFirst({
    where: { id, userId },
    select: {
      id: true,
      name: true,
      nodes: true,
      edges: true,
      viewport: true,
    },
  });
  if (!workflow) notFound();

  // Prisma returns Json columns as `JsonValue` — narrow to our typed shape.
  // Validation happens at the API write boundary (PATCH route), so trusting
  // the DB read here is safe.
  const graph: WorkflowGraph = {
    nodes: workflow.nodes as unknown as WorkflowGraph["nodes"],
    edges: workflow.edges as unknown as WorkflowGraph["edges"],
    viewport: workflow.viewport as unknown as WorkflowGraph["viewport"],
  };

  return (
    <main className="flex h-full flex-col overflow-hidden">
      <CanvasTopBar workflowId={workflow.id} workflowName={workflow.name} />
      <div className="relative flex-1 overflow-hidden bg-[var(--color-canvas-bg)]">
        <CanvasShell workflowId={workflow.id} initialGraph={graph} />
      </div>
    </main>
  );
}
