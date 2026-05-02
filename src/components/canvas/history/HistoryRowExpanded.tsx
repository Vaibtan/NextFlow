"use client";

import { useEffect, useState } from "react";
import { Check, Clock, SkipForward, X } from "lucide-react";
import { formatDurationMs } from "@/lib/format";
import { cn } from "@/lib/cn";

interface NodeExecutionSummary {
  id: string;
  nodeId: string;
  status: string;
  output: unknown;
  error: { code?: string; message?: string } | null;
  durationMs: number | null;
}

interface RunDetail {
  run: {
    id: string;
    executions: NodeExecutionSummary[];
  };
}

const STATUS_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  pending: Clock,
  running: Clock,
  success: Check,
  failed: X,
  skipped: SkipForward,
};

const STATUS_COLOR: Record<string, string> = {
  pending: "text-neutral-400",
  running: "text-amber-500",
  success: "text-emerald-500",
  failed: "text-red-500",
  skipped: "text-neutral-400",
};

export function HistoryRowExpanded({
  runId,
  nodeNamesById,
}: {
  runId: string;
  nodeNamesById: Record<string, string>;
}) {
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/runs/${runId}`);
        if (!res.ok) {
          setError(`HTTP ${res.status}`);
          return;
        }
        const json = (await res.json()) as RunDetail;
        if (!cancelled) setDetail(json);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load run detail");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId]);

  if (error) {
    return <div className="px-7 py-2 text-[11px] text-red-600">{error}</div>;
  }
  if (!detail) {
    return <div className="px-7 py-2 text-[11px] italic text-neutral-400">Loading…</div>;
  }

  return (
    <ul className="border-l-2 border-neutral-100 px-7 pb-3 pt-1">
      {detail.run.executions.map((exec) => {
        const Icon = STATUS_ICON[exec.status] ?? Clock;
        const colorClass = STATUS_COLOR[exec.status] ?? "text-neutral-400";
        const name = nodeNamesById[exec.nodeId] ?? exec.nodeId.slice(0, 8);
        const excerpt = describeOutput(exec.output);
        return (
          <li
            key={exec.id}
            className="relative flex items-start gap-2 py-1.5 pl-3 text-[11px]"
          >
            <span
              aria-hidden="true"
              className="absolute -left-px top-3 h-px w-2 bg-neutral-200"
            />
            <Icon className={cn("mt-0.5 h-3 w-3 shrink-0", colorClass)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="truncate font-medium text-neutral-800">{name}</span>
                <span className="shrink-0 text-[10px] text-neutral-400">
                  {formatDurationMs(exec.durationMs)}
                </span>
              </div>
              {exec.error?.message && (
                <p className="mt-0.5 truncate text-[10.5px] text-red-600">
                  {exec.error.code && `[${exec.error.code}] `}
                  {exec.error.message}
                </p>
              )}
              {!exec.error?.message && excerpt && (
                <p className="mt-0.5 line-clamp-1 text-[10.5px] text-neutral-500">
                  {excerpt}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function describeOutput(output: unknown): string | null {
  if (output === null || output === undefined) return null;
  if (typeof output === "string") return output;
  if (typeof output === "number" || typeof output === "boolean") return String(output);
  if (typeof output === "object") {
    const o = output as { url?: string; text?: string; value?: unknown };
    if (typeof o.url === "string") return o.url;
    if (typeof o.text === "string") return o.text;
    if (o.value !== undefined) return describeOutput(o.value);
  }
  try {
    return JSON.stringify(output);
  } catch {
    return null;
  }
}
