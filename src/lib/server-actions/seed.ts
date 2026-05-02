"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { buildSampleWorkflow } from "@/lib/sample-workflow";

const SEED_FLAG_KEY = "hasSeenSeed";

/**
 * Un-gated. Creates a fresh sample-workflow row owned by the signed-in user.
 * Used by the empty-state "Try the Sample" CTA — re-runnable on demand.
 * Does NOT touch Clerk metadata (the gate is owned by the wrapper below).
 */
export async function createSampleWorkflowAction(): Promise<never> {
  const userId = await requireUserId();
  const id = await createSampleWorkflowFor(userId);
  revalidatePath("/workflows");
  redirect(`/workflows/${id}`);
}

/**
 * Gated. Called from the dashboard RSC on every load. Seeds the sample
 * workflow ONCE per user, the first time they land on the dashboard.
 *
 * Per design-decisions §8 the gate is sequential, NOT a single transaction
 * (Clerk is an external system; we cannot hold a Prisma TX across an HTTP
 * call). Failure modes:
 *   - DB write succeeds but Clerk metadata update fails → next visit will
 *     re-enter this function, see `count > 0`, skip the seed, then retry the
 *     metadata flip on the next pass. Idempotent.
 *   - DB write fails → throw; Clerk metadata never touched; next visit
 *     retries from scratch.
 *
 * The dual gate (Clerk flag + workflow-count guard) is what makes this
 * crash-safe across the Clerk update.
 */
export async function seedSampleWorkflowOnce(userId: string): Promise<void> {
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const flag = (user.publicMetadata as Record<string, unknown>)[SEED_FLAG_KEY];

  if (flag === true) return;

  const existingCount = await db.workflow.count({ where: { userId } });
  if (existingCount > 0) {
    // The user already has a workflow (likely from a prior partial seed where
    // the DB write succeeded but the metadata flip didn't). Just flip the
    // flag and exit — re-seeding would be confusing.
    await safeFlipFlag(client, userId);
    return;
  }

  await createSampleWorkflowFor(userId);
  await safeFlipFlag(client, userId);
}

async function createSampleWorkflowFor(userId: string): Promise<string> {
  const sample = buildSampleWorkflow();
  const created = await db.workflow.create({
    data: {
      userId,
      name: "Sample · Marketing Post Generator",
      nodes: sample.nodes as unknown as Prisma.InputJsonValue,
      edges: sample.edges as unknown as Prisma.InputJsonValue,
      viewport: sample.viewport as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  return created.id;
}

async function safeFlipFlag(
  client: Awaited<ReturnType<typeof clerkClient>>,
  userId: string,
): Promise<void> {
  try {
    await client.users.updateUserMetadata(userId, {
      publicMetadata: { [SEED_FLAG_KEY]: true },
    });
  } catch (err) {
    // Don't fail the dashboard render if Clerk hiccups — the workflow-count
    // guard above absorbs the next-visit replay.
    console.error("[seed] failed to update Clerk hasSeenSeed metadata", err);
  }
}
