"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

interface InlineRenameProps {
  value: string;
  onSave: (next: string) => void | Promise<void>;
  onCancel?: () => void;
  active: boolean;
  /** Called when Enter saves OR Esc cancels OR blur — before saving/cancelling. */
  setActive: (next: boolean) => void;
  className?: string;
  inputClassName?: string;
}

/**
 * Inline-editable text field. Enter or blur saves; Esc cancels (restores
 * original value). Selects-all on focus for fast rename. Reused on the
 * canvas top bar in Slice 5.
 */
export function InlineRename({
  value,
  onSave,
  onCancel,
  active,
  setActive,
  className,
  inputClassName,
}: InlineRenameProps) {
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active) {
      setDraft(value);
      // wait a tick so the input is mounted
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  }, [active, value]);

  if (!active) {
    return (
      <button
        type="button"
        onClick={() => setActive(true)}
        className={cn(
          "rounded px-1 -mx-1 text-left hover:bg-neutral-100",
          "truncate transition-colors",
          className,
        )}
      >
        {value}
      </button>
    );
  }

  const commit = async () => {
    const next = draft.trim();
    if (!next || next === value) {
      setActive(false);
      onCancel?.();
      return;
    }
    setActive(false);
    await onSave(next);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void commit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setActive(false);
          onCancel?.();
        }
      }}
      className={cn(
        "rounded border border-brand-300 bg-white px-1 -mx-1",
        "outline-none ring-2 ring-brand-200",
        inputClassName,
        className,
      )}
    />
  );
}
