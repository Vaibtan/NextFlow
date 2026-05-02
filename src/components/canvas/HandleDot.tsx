"use client";

import { Handle, Position, type HandleProps } from "@xyflow/react";
import { type HandleType, colorForType } from "@/lib/types/handles";
import { cn } from "@/lib/cn";

interface HandleDotProps extends Omit<HandleProps, "type" | "position"> {
  /** Whether this is a target (incoming) or source (outgoing) handle. */
  flow: "target" | "source";
  /** Logical handle type — drives the dot color. */
  handleType: HandleType;
  /** Required-input marker (small asterisk overlaid). */
  required?: boolean;
}

/**
 * React Flow `<Handle>` wrapper that renders the colored 10px dot from
 * `ref_image_2.png`. Targets render flush to the left edge of the parent
 * row; sources flush to the right.
 */
export function HandleDot({
  flow,
  handleType,
  required,
  id,
  isConnectable,
  isValidConnection,
  className,
  ...rest
}: HandleDotProps) {
  const color = colorForType(handleType);
  const position = flow === "target" ? Position.Left : Position.Right;

  return (
    <Handle
      {...rest}
      id={id}
      type={flow}
      position={position}
      isConnectable={isConnectable}
      isValidConnection={isValidConnection}
      className={cn(
        "!h-2.5 !w-2.5 !border-2 !border-white",
        required && "ring-1 ring-offset-1 ring-amber-300",
        className,
      )}
      style={{ background: color }}
    />
  );
}
