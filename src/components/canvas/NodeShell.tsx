"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

interface NodeShellProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: number;
  /** When true, applies the `nf-glow` pulsating animation (Slice 8 active runs). */
  isExecuting?: boolean;
  /** Selected on the canvas — adds a brand ring. */
  isSelected?: boolean;
  /** Failed/skipped runtime state — colored border (Slice 11). */
  runState?: "idle" | "success" | "failed" | "skipped";
}

/**
 * Outer card chrome shared by every node type. Drop shadow + rounded
 * corners + selected/exec/runState styling.
 */
export const NodeShell = React.forwardRef<HTMLDivElement, NodeShellProps>(
  (
    {
      className,
      width = 280,
      isExecuting,
      isSelected,
      runState = "idle",
      children,
      style,
      ...rest
    },
    ref,
  ) => {
    return (
      <div
        ref={ref}
        style={{ width, ...style }}
        className={cn(
          "relative rounded-xl border bg-white shadow-[var(--shadow-node)]",
          "transition-shadow hover:shadow-[var(--shadow-node-hover)]",
          runState === "idle" && "border-neutral-200",
          runState === "success" && "border-emerald-300",
          runState === "failed" && "border-red-300",
          runState === "skipped" && "border-neutral-300 opacity-60",
          isSelected && "ring-2 ring-brand-300",
          isExecuting && "nf-glow",
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
NodeShell.displayName = "NodeShell";
