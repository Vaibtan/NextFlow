"use client";

import { useNodeConnections } from "@xyflow/react";
import { type HandleType } from "@/lib/types/handles";
import { HandleDot } from "./HandleDot";
import { cn } from "@/lib/cn";

interface InputRowProps {
  nodeId: string;
  handleId: string;
  label: string;
  handleType: HandleType;
  required?: boolean;
  /** When true, this handle accepts multiple incoming edges (e.g., Gemini Image Vision). */
  multi?: boolean;
  /**
   * The manual input control. Shown UNLESS at least one edge connects to
   * this handle, in which case it's replaced with a "connected" pill (per
   * TASK.md line 58 — applies uniformly to single AND multi inputs).
   * Receives `disabled` so it can grey itself out.
   */
  renderManual?: (state: { disabled: boolean }) => React.ReactNode;
  /** Optional trailing button (e.g., per-row delete on Request-Inputs fields). */
  trailing?: React.ReactNode;
}

/**
 * Single labeled input row inside a node body. Left-edge handle dot +
 * label + (manual control | connected pill).
 *
 * Connection-disables-manual rule (design-decisions §5c): the moment ANY
 * edge lands on this handle, the manual control is disabled. This holds
 * regardless of `multi` — `multi` only governs how many connections may
 * coexist, not whether manual entry coexists with connections.
 */
export function InputRow({
  nodeId,
  handleId,
  label,
  handleType,
  required,
  renderManual,
  trailing,
}: InputRowProps) {
  const connections = useNodeConnections({
    id: nodeId,
    handleType: "target",
    handleId,
  });
  const isConnected = connections.length > 0;

  return (
    <div className="relative px-3 py-2">
      <HandleDot
        flow="target"
        id={handleId}
        handleType={handleType}
        required={required}
      />

      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1 text-xs font-medium text-neutral-700">
          {label}
          {required && <span className="text-amber-500">*</span>}
        </span>
        <div className="flex-1" />
        {trailing}
      </div>

      {renderManual && (
        <div className={cn("mt-1.5 transition-opacity", isConnected && "opacity-50")}>
          {renderManual({ disabled: isConnected })}
          {isConnected && (
            <p className="mt-1 text-[10.5px] italic text-neutral-500">
              Connected — manual input disabled
            </p>
          )}
        </div>
      )}
    </div>
  );
}
