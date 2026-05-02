"use client";

import { Check, CircleAlert, Loader2 } from "lucide-react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import { cn } from "@/lib/cn";

/**
 * Tiny pill in the canvas top bar that surfaces autosave state:
 *   idle   → empty (no clutter when there's nothing to say)
 *   saving → spinner + "Saving…"
 *   saved  → check + "Saved"
 *   error  → alert + saveError message; click retries by triggering a
 *            no-op store mutation that re-arms the autosave timer.
 */
export function SaveStatusPill() {
  const status = useCanvasStore((s) => s.saveStatus);
  const error = useCanvasStore((s) => s.saveError);
  const setNodes = useCanvasStore((s) => s.setNodes);

  if (status === "idle") return null;

  if (status === "saving") {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-neutral-50 px-2 text-[11px] text-neutral-600">
        <Loader2 className="h-3 w-3 animate-spin" />
        Saving…
      </span>
    );
  }

  if (status === "saved") {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-emerald-50 px-2 text-[11px] font-medium text-emerald-700">
        <Check className="h-3 w-3" />
        Saved
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setNodes((nds) => [...nds])}
      title={error ?? "Save failed — click to retry"}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md bg-red-50 px-2 text-[11px] font-medium text-red-700",
        "hover:bg-red-100",
      )}
    >
      <CircleAlert className="h-3 w-3" />
      Save failed
    </button>
  );
}
