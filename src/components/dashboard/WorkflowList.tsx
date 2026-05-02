import { WorkflowRow, type WorkflowSummary } from "./WorkflowRow";

export function WorkflowList({ workflows }: { workflows: WorkflowSummary[] }) {
  return (
    <div className="mx-auto w-full max-w-4xl px-8 py-6">
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
        <div className="flex items-center gap-4 border-b border-neutral-200 bg-neutral-50/60 px-6 py-2.5">
          <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Name
          </span>
          <span className="w-[64px] text-center text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Open
          </span>
          <span className="w-8" />
        </div>
        {workflows.map((w) => (
          <WorkflowRow key={w.id} workflow={w} />
        ))}
      </div>
    </div>
  );
}
