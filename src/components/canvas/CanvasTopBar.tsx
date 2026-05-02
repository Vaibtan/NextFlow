"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, History, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InlineRename } from "@/components/InlineRename";
import { SaveStatusPill } from "@/components/canvas/SaveStatusPill";
import { renameWorkflowAction } from "@/lib/server-actions/workflows";
import { useRunControls } from "@/lib/hooks/use-run-controls";
import { useRunStore } from "@/lib/store/run-store";
import { useCanvasStore } from "@/lib/store/canvas-store";
import { HistorySidebar } from "@/components/canvas/history/HistorySidebar";
import { ExportWorkflowButton } from "@/components/canvas/ExportWorkflowButton";
import type { RunScope } from "@/lib/schemas/run";
import { cn } from "@/lib/cn";

interface CanvasTopBarProps {
  workflowId: string;
  workflowName: string;
}

export function CanvasTopBar({ workflowId, workflowName }: CanvasTopBarProps) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [, startTransition] = useTransition();

  const { start, cancel, isRunActive, isStarting } = useRunControls({ workflowId });
  const currentRunId = useRunStore((s) => s.currentRunId);
  const selectedNodeIds = useCanvasStore((s) => s.selectedNodeIds);

  // Run-button label flips between full / single / partial based on the
  // current selection. Single-select fires `scope.type === "single"` so
  // the API preflight knows to honor cached upstream output for siblings.
  const runScope: RunScope =
    selectedNodeIds.length === 0
      ? { type: "full" }
      : selectedNodeIds.length === 1 && selectedNodeIds[0]
        ? { type: "single", nodeIds: [selectedNodeIds[0]] }
        : { type: "partial", nodeIds: selectedNodeIds };
  const runLabel =
    selectedNodeIds.length === 0
      ? "Run"
      : selectedNodeIds.length === 1
        ? "Run Selected"
        : `Run Selected (${selectedNodeIds.length})`;

  const handleRename = (next: string) => {
    startTransition(async () => {
      await renameWorkflowAction(workflowId, next);
      router.refresh();
    });
  };

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-4">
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

      <SaveStatusPill />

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

      {isRunActive ? (
        <Button
          size="sm"
          variant="danger"
          onClick={cancel}
          className="gap-1.5"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          Cancel
        </Button>
      ) : (
        <Button
          size="sm"
          onClick={() => start(runScope)}
          disabled={isStarting}
          className="gap-1.5"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {isStarting ? "Starting…" : runLabel}
        </Button>
      )}

      <ExportWorkflowButton workflowId={workflowId} />

      <button
        type="button"
        onClick={() => setHistoryOpen((v) => !v)}
        aria-label="Toggle run history"
        aria-pressed={historyOpen}
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-lg border bg-white",
          historyOpen
            ? "border-brand-300 text-brand-700"
            : "border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900",
        )}
      >
        <History className="h-4 w-4" />
      </button>

      <HistorySidebar
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        workflowId={workflowId}
      />

      {/* Thin run-progress strip across the top edge while the run is in flight. */}
      {isRunActive && currentRunId && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden",
          )}
          aria-hidden="true"
        >
          <div className="h-full w-1/3 animate-[runbar_1.6s_ease-in-out_infinite] bg-brand-500" />
        </div>
      )}
    </header>
  );
}
