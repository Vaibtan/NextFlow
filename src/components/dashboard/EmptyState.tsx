import { Sparkles } from "lucide-react";
import { CreateWorkflowButton } from "./CreateWorkflowButton";
import { TrySampleButton } from "./TrySampleButton";

/**
 * Dashboard empty state shown when the user has zero workflows.
 * - "Create your first workflow" → server action that returns a redirect.
 * - "Try the Sample" → un-gated `createSampleWorkflow` (Slice 3).
 */
export function EmptyState() {
  return (
    <div className="flex flex-1 items-center justify-center px-8 py-16">
      <div className="flex max-w-md flex-col items-center text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-100 text-brand-600 shadow-sm">
          <Sparkles className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 className="mb-2 text-2xl font-semibold tracking-tight text-neutral-900">
          No workflows yet
        </h2>
        <p className="mb-8 text-sm leading-relaxed text-neutral-600">
          Build your first multi-step LLM workflow on a visual canvas. Wire up
          Gemini, image crops, and custom inputs — then run them in parallel.
        </p>
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <CreateWorkflowButton size="lg" label="Create your first workflow" />
          <TrySampleButton size="lg" />
        </div>
      </div>
    </div>
  );
}
