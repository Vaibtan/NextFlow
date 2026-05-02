"use client";

import { type HandleType } from "@/lib/types/handles";
import { HandleDot } from "./HandleDot";

interface OutputRowProps {
  handleId: string;
  label: string;
  handleType: HandleType;
  /** Optional preview block (image thumbnail, text excerpt, etc.). */
  children?: React.ReactNode;
}

export function OutputRow({ handleId, label, handleType, children }: OutputRowProps) {
  return (
    <div className="relative px-3 py-2">
      <HandleDot flow="source" id={handleId} handleType={handleType} />
      <div className="flex items-center justify-end gap-2">
        <span className="text-xs font-medium text-neutral-700">{label}</span>
      </div>
      {children && <div className="mt-1.5">{children}</div>}
    </div>
  );
}
