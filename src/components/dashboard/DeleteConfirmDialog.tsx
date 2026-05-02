"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";

interface DeleteConfirmDialogProps {
  open: boolean;
  workflowName: string;
  onCancel: () => void;
  onConfirm: () => void;
  isPending?: boolean;
}

/**
 * Native <dialog> backed modal. No focus-trap library — the Esc handler +
 * dialog primitive cover the basics for this trial.
 */
export function DeleteConfirmDialog({
  open,
  workflowName,
  onCancel,
  onConfirm,
  isPending,
}: DeleteConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onCancel}
      className="rounded-2xl p-0 backdrop:bg-neutral-900/40 backdrop:backdrop-blur-sm"
    >
      <div className="w-[420px] max-w-[92vw] p-6">
        <h2 className="text-lg font-semibold text-neutral-900">Delete workflow?</h2>
        <p className="mt-2 text-sm text-neutral-600">
          <span className="font-medium text-neutral-900">{workflowName}</span> and its
          run history will be permanently deleted. This cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={isPending}>
            {isPending ? "Deleting…" : "Delete"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
