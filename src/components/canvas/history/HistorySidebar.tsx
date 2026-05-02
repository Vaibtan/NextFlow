"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import { useRunStore } from "@/lib/store/run-store";
import { HistoryRow, type HistoryRunSummary } from "./HistoryRow";

interface RunsPage {
  runs: HistoryRunSummary[];
  nextCursor: string | null;
}

/**
 * Right-side slide-in history sidebar. Lazy-loads runs from
 * `/api/workflows/:id/runs` on open + on "Load more". Live runs append
 * to the top via a poll-on-currentRunId trigger (cheaper than a full
 * Realtime workflow-scoped subscription).
 */
export function HistorySidebar({
  open,
  onClose,
  workflowId,
}: {
  open: boolean;
  onClose: () => void;
  workflowId: string;
}) {
  const nodeNames = useCanvasStore((s) =>
    Object.fromEntries(s.nodes.map((n) => [n.id, n.type ?? n.id])),
  );
  const currentRunId = useRunStore((s) => s.currentRunId);
  const isRunActive = useRunStore((s) => s.isRunActive);

  const [runs, setRuns] = useState<HistoryRunSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = async (cursor?: string | null): Promise<RunsPage | null> => {
    const url = new URL(
      `/api/workflows/${workflowId}/runs`,
      window.location.origin,
    );
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url.toString());
    if (!res.ok) {
      setError(`HTTP ${res.status}`);
      return null;
    }
    setError(null);
    return (await res.json()) as RunsPage;
  };

  // Initial load + reload when the sidebar is opened.
  useEffect(() => {
    if (!open) return;
    setIsLoading(true);
    void fetchPage(null).then((page) => {
      if (page) {
        setRuns(page.runs);
        setNextCursor(page.nextCursor);
      }
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workflowId]);

  // Refresh on run completion so the latest row appears at the top.
  useEffect(() => {
    if (!open) return;
    if (isRunActive) return;
    if (!currentRunId) return;
    void fetchPage(null).then((page) => {
      if (page) {
        setRuns(page.runs);
        setNextCursor(page.nextCursor);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunActive, currentRunId, open]);

  const loadMore = async () => {
    if (!nextCursor) return;
    setIsLoading(true);
    const page = await fetchPage(nextCursor);
    if (page) {
      setRuns((prev) => [...prev, ...page.runs]);
      setNextCursor(page.nextCursor);
    }
    setIsLoading(false);
  };

  return (
    <aside
      aria-hidden={!open}
      className={`absolute right-0 top-0 z-30 flex h-full w-[360px] max-w-[80vw] flex-col border-l border-neutral-200 bg-white shadow-2xl transition-transform duration-200 ${
        open ? "translate-x-0" : "translate-x-full"
      }`}
    >
      <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-neutral-900">Run history</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close history"
          className="flex h-7 w-7 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="flex-1 overflow-y-auto">
        {error && (
          <div className="px-4 py-3 text-[12px] text-red-600">
            Failed to load history: {error}
          </div>
        )}
        {!error && runs.length === 0 && !isLoading && (
          <div className="px-4 py-10 text-center text-[12px] text-neutral-400">
            No runs yet. Click <span className="font-medium">Run</span> on the top
            bar to start one.
          </div>
        )}
        <ul className="divide-y divide-neutral-200">
          {runs.map((r) => (
            <HistoryRow key={r.id} run={r} nodeNamesById={nodeNames} />
          ))}
        </ul>
        {nextCursor && (
          <div className="px-4 py-3">
            <button
              type="button"
              onClick={loadMore}
              disabled={isLoading}
              className="w-full rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-[11.5px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              {isLoading ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
