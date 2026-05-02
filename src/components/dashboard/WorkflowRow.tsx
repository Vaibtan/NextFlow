"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Trash2, Pencil } from "lucide-react";
import { InlineRename } from "@/components/InlineRename";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { formatRelativeTime } from "@/lib/format";
import {
  deleteWorkflowAction,
  renameWorkflowAction,
} from "@/lib/server-actions/workflows";

export interface WorkflowSummary {
  id: string;
  name: string;
  updatedAt: string; // ISO
  isRunning: boolean;
}

export function WorkflowRow({ workflow }: { workflow: WorkflowSummary }) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleRename = (next: string) => {
    startTransition(async () => {
      await renameWorkflowAction(workflow.id, next);
      router.refresh();
    });
  };

  const handleDelete = () => {
    startTransition(async () => {
      await deleteWorkflowAction(workflow.id);
      setConfirmOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="group flex items-center gap-4 border-b border-neutral-200 px-6 py-4 transition-colors hover:bg-neutral-50">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <InlineRename
            value={workflow.name}
            active={renaming}
            setActive={setRenaming}
            onSave={handleRename}
            className="text-sm font-medium text-neutral-900"
            inputClassName="text-sm font-medium"
          />
          {workflow.isRunning && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              Running
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-neutral-500">
          Edited {formatRelativeTime(workflow.updatedAt)}
        </p>
      </div>

      <Link
        href={`/workflows/${workflow.id}`}
        className="rounded-md px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
      >
        Open
      </Link>

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Workflow actions"
          className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
        >
          <MoreHorizontal className="h-4 w-4" />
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
            <div className="absolute right-0 top-9 z-20 w-40 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setRenaming(true);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-neutral-700 hover:bg-neutral-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmOpen(true);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </>
        )}
      </div>

      <DeleteConfirmDialog
        open={confirmOpen}
        workflowName={workflow.name}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
        isPending={isPending}
      />
    </div>
  );
}
