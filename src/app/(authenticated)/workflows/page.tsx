import { db } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { WorkflowList } from "@/components/dashboard/WorkflowList";
import { CreateWorkflowButton } from "@/components/dashboard/CreateWorkflowButton";
import { ImportWorkflowButton } from "@/components/dashboard/ImportWorkflowButton";
import { WindowFocusRefresh } from "@/components/WindowFocusRefresh";
import { seedSampleWorkflowOnce } from "@/lib/server-actions/seed";
import type { WorkflowSummary } from "@/components/dashboard/WorkflowRow";

export const dynamic = "force-dynamic";

export default async function WorkflowsPage() {
  const userId = await requireUserId();

  // First-time visitors get the sample workflow auto-seeded so the reviewer
  // can run it without manual setup. Idempotent across partial failures —
  // see seedSampleWorkflowOnce comments + design-decisions §8.
  await seedSampleWorkflowOnce(userId);

  const rows = await db.workflow.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      runs: {
        where: { status: "running" },
        select: { id: true },
        take: 1,
      },
    },
  });

  const workflows: WorkflowSummary[] = rows.map((w) => ({
    id: w.id,
    name: w.name,
    updatedAt: w.updatedAt.toISOString(),
    isRunning: w.runs.length > 0,
  }));

  const isEmpty = workflows.length === 0;

  return (
    <main className="flex flex-1 flex-col overflow-hidden">
      <WindowFocusRefresh />
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-8 py-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
            Workflows
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            Visual LLM workflows you&apos;ve built or imported.
          </p>
        </div>
        {!isEmpty && (
          <div className="flex items-center gap-2">
            <ImportWorkflowButton />
            <CreateWorkflowButton />
          </div>
        )}
      </header>
      <div className="flex flex-1 flex-col overflow-y-auto">
        {isEmpty ? <EmptyState /> : <WorkflowList workflows={workflows} />}
      </div>
    </main>
  );
}
