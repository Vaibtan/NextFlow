"use client";

import { useState } from "react";
import { Info, MoreHorizontal, Play, Trash2 } from "lucide-react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import { useRunControls } from "@/lib/hooks/use-run-controls";
import { cn } from "@/lib/cn";

interface NodeHeaderProps {
  nodeId: string;
  title: string;
  /** Slot for nodes that need a header-level control (e.g., Gemini model picker). */
  rightSlot?: React.ReactNode;
  /** Show the per-node Run pill (Slice 9 wires it; stubbed before then). */
  showRunPill?: boolean;
  /** Hide the "..." menu (used by Request-Inputs + Response — non-deletable). */
  hideMenu?: boolean;
  /** Tooltip / aria-description for the info icon. */
  description?: string;
}

/**
 * Header row inside a NodeShell. Title + info icon on the left;
 * model-selector slot + Run pill + "..." menu on the right.
 */
export function NodeHeader({
  nodeId,
  title,
  rightSlot,
  showRunPill = true,
  hideMenu = false,
  description,
}: NodeHeaderProps) {
  // Store-backed delete keeps the canvas single-source-of-truth and
  // atomically prunes incident edges (no dangling state for autosave).
  const deleteNode = useCanvasStore((s) => s.deleteNode);
  const isLocked = useCanvasStore((s) => s.isLocked);
  const workflowId = useCanvasStore((s) => s.workflowId);
  const { start, isStarting } = useRunControls({ workflowId: workflowId ?? "" });
  const [menuOpen, setMenuOpen] = useState(false);

  const onDelete = () => {
    setMenuOpen(false);
    deleteNode(nodeId);
  };

  return (
    <div className="flex items-center gap-1.5 border-b border-neutral-200/70 px-3 py-2">
      <span className="truncate text-[13px] font-semibold text-neutral-900">{title}</span>
      <button
        type="button"
        aria-label={description ?? `${title} info`}
        title={description}
        className="flex h-4 w-4 items-center justify-center text-neutral-400 hover:text-neutral-600"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      <div className="flex-1" />

      {rightSlot}

      {showRunPill && (
        <button
          type="button"
          aria-label="Run this node"
          onClick={() =>
            start({ type: "single", nodeIds: [nodeId] })
          }
          disabled={isLocked || isStarting || !workflowId}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-md bg-emerald-100 px-2",
            "text-[11px] font-semibold text-emerald-700",
            "ring-1 ring-inset ring-emerald-200 hover:bg-emerald-200",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        >
          <Play className="h-3 w-3 fill-current" />
          Run
        </button>
      )}

      {!hideMenu && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            disabled={isLocked}
            aria-label="Node actions"
            className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 disabled:opacity-50"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                onClick={() => setMenuOpen(false)}
                className="fixed inset-0 z-10 cursor-default bg-transparent"
              />
              <div className="absolute right-0 top-7 z-20 w-32 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
                <button
                  type="button"
                  onClick={onDelete}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
