"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, History, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InlineRename } from "@/components/InlineRename";
import { renameWorkflowAction } from "@/lib/server-actions/workflows";

interface CanvasTopBarProps {
  workflowId: string;
  workflowName: string;
}

/**
 * Top toolbar for the canvas page. Mirrors ref_image_2.png layout:
 * back arrow + workflow name pill on the left, cost-pill placeholders +
 * Run/History on the right. Run wires up in Slice 8; cost pills are static.
 */
export function CanvasTopBar({ workflowId, workflowName }: CanvasTopBarProps) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [, startTransition] = useTransition();

  const handleRename = (next: string) => {
    startTransition(async () => {
      await renameWorkflowAction(workflowId, next);
      router.refresh();
    });
  };

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-4">
      <Link
        href="/workflows"
        aria-label="Back to dashboard"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>

      <div className="flex h-9 items-center rounded-lg border border-neutral-200 bg-white px-3 text-sm shadow-sm">
        <InlineRename
          value={workflowName}
          active={renaming}
          setActive={setRenaming}
          onSave={handleRename}
          className="text-sm font-medium text-neutral-900"
          inputClassName="text-sm font-medium"
        />
      </div>

      <div className="flex-1" />

      {/* Cost-indicator pills (cosmetic — Galaxy.ai parity per ref_image_2). */}
      <div className="hidden items-center gap-2 sm:flex">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-600">
          <span className="font-semibold text-neutral-900">Est</span> 0.00 M
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-600">
          <span className="font-semibold text-neutral-900">Bal</span> 0.00 M
        </span>
      </div>

      <Button size="sm" disabled aria-disabled="true" className="gap-1.5">
        <Play className="h-3.5 w-3.5 fill-current" />
        Run
      </Button>

      <button
        type="button"
        aria-label="Run history"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
        disabled
      >
        <History className="h-4 w-4" />
      </button>
    </header>
  );
}
