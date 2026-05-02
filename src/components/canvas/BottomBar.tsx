"use client";

import { Plus, StickyNote } from "lucide-react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import { cn } from "@/lib/cn";

/**
 * Floating bottom-center toolbar — Galaxy.ai parity. The "+" opens the
 * node picker; the sticky-note button is rendered disabled with a
 * "Coming soon" tooltip (TASK.md doesn't require notes for this trial).
 */
export function BottomBar() {
  const openPicker = useCanvasStore((s) => s.openPicker);
  const isLocked = useCanvasStore((s) => s.isLocked);

  return (
    <div className="pointer-events-none absolute bottom-6 left-1/2 z-20 -translate-x-1/2">
      <div
        className={cn(
          "pointer-events-auto flex items-center gap-1 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg",
          isLocked && "opacity-60",
        )}
      >
        <button
          type="button"
          disabled
          title="Sticky note — coming soon"
          aria-label="Add a sticky note (coming soon)"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400"
        >
          <StickyNote className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={isLocked}
          aria-label="Add a node"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openPicker({ x: rect.left + rect.width / 2, y: rect.top });
          }}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
            isLocked
              ? "cursor-not-allowed bg-neutral-200 text-neutral-400"
              : "bg-brand-600 text-white hover:bg-brand-700",
          )}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
