"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { buildBlankWorkflow } from "@/lib/blank-workflow";

/**
 * Server action: create a new blank workflow and redirect to its canvas.
 * Used by the dashboard "Create new workflow" button + EmptyState CTA.
 */
export async function createWorkflowAction(): Promise<never> {
  const userId = await requireUserId();
  const blank = buildBlankWorkflow();
  const created = await db.workflow.create({
    data: {
      userId,
      name: "Untitled workflow",
      nodes: blank.nodes as unknown as Prisma.InputJsonValue,
      edges: blank.edges as unknown as Prisma.InputJsonValue,
      viewport: blank.viewport as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  // Throws a NEXT_REDIRECT — never returns to caller.
  redirect(`/workflows/${created.id}`);
}

export async function renameWorkflowAction(id: string, name: string): Promise<void> {
  const userId = await requireUserId();
  if (!name.trim()) throw new Error("Workflow name must not be empty");
  if (name.length > 120) throw new Error("Workflow name is too long");

  const owned = await db.workflow.findFirst({ where: { id, userId }, select: { id: true } });
  if (!owned) throw new Error("Workflow not found");

  await db.workflow.update({ where: { id }, data: { name } });
  revalidatePath("/workflows");
}

export async function deleteWorkflowAction(id: string): Promise<void> {
  const userId = await requireUserId();
  const owned = await db.workflow.findFirst({ where: { id, userId }, select: { id: true } });
  if (!owned) throw new Error("Workflow not found");
  await db.workflow.delete({ where: { id } });
  revalidatePath("/workflows");
}
