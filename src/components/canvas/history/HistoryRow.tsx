"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatRelativeTime, formatDurationMs } from "@/lib/format";
import { formatScope } from "@/lib/format-scope";
import { HistoryRowExpanded } from "./HistoryRowExpanded";
import type { RunScope } from "@/lib/schemas/run";
import { cn } from "@/lib/cn";

export interface HistoryRunSummary {
  id: string;
  scope: RunScope;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: { code?: string; message?: string } | null;
  triggerRunId: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  running: "bg-amber-50 text-amber-700 ring-amber-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
  partial: "bg-amber-50 text-amber-700 ring-amber-200",
};

export function HistoryRow({
  run,
  nodeNamesById,
}: {
  run: HistoryRunSummary;
  nodeNamesById: Record<string, string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const badgeClass = STATUS_BADGE[run.status] ?? STATUS_BADGE.running;

  return (
    <li className="group">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start gap-2 px-4 py-3 text-left hover:bg-neutral-50"
      >
        {expanded ? (
          <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
        ) : (
          <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset uppercase tracking-wide",
                badgeClass,
              )}
            >
              {run.status}
            </span>
            <span className="truncate text-[11.5px] font-medium text-neutral-800">
              {formatScope(run.scope, nodeNamesById)}
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-500">
            <span>{formatRelativeTime(run.startedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDurationMs(run.durationMs)}</span>
          </p>
        </div>
      </button>
      {expanded && <HistoryRowExpanded runId={run.id} nodeNamesById={nodeNamesById} />}
    </li>
  );
}
