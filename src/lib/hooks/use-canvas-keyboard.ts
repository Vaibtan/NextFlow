"use client";

import { useEffect } from "react";
import { undoControls, useCanvasStore } from "@/lib/store/canvas-store";

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (EDITABLE_TAGS.has(target.tagName)) return true;
  return target.isContentEditable;
}

/**
 * Canvas-level keyboard shortcuts:
 *   - Ctrl/Cmd+Z       → undo
 *   - Ctrl/Cmd+Shift+Z → redo
 *   - Ctrl+Y           → redo (Windows convention)
 *
 * Delete/Backspace is delegated to React Flow's `deleteKeyCode` prop and
 * respects each node's `deletable` flag (RI/Response opt out).
 *
 * Shortcuts are gated on `!isLocked` (Slice 8 sets `isLocked` while a run
 * is in flight) and on the active element NOT being an input/textarea —
 * we never want Cmd+Z inside a textarea to undo canvas-level state.
 */
export function useCanvasKeyboard() {
  const isLocked = useCanvasStore((s) => s.isLocked);

  useEffect(() => {
    if (isLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;

      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undoControls.undo();
      } else if ((key === "z" && e.shiftKey) || (e.ctrlKey && key === "y")) {
        e.preventDefault();
        undoControls.redo();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLocked]);
}
