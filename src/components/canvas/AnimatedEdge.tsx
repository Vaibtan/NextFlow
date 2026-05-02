"use client";

import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";
import { colorForType, type HandleType } from "@/lib/types/handles";

interface EdgeDataShape {
  type?: HandleType;
  /** Slice 8 toggles this when the edge sits on an actively-executing path. */
  isActive?: boolean;
}

/**
 * Custom edge component. Stroke color is keyed off the source handle's
 * type (`data.type`) — orange/blue/etc. per `EDGE_COLOR`. Edges into the
 * Response node end up `type: "result"` (green) by construction.
 *
 * `animated: true` on the edge enables React Flow's built-in dash
 * animation (CSS `react-flow__edge.animated`), so we don't render extra
 * SVG paths here.
 *
 * The `data.isActive` purple overlay wires up in Slice 8.
 */
export function AnimatedEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  selected,
}: EdgeProps) {
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const edgeData = (data ?? {}) as EdgeDataShape;
  const baseColor = edgeData.type ? colorForType(edgeData.type) : "#9ca3af";
  const isActive = edgeData.isActive === true;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: baseColor,
          strokeWidth: selected ? 2.5 : 2,
          opacity: 0.85,
        }}
      />
      {isActive && (
        // Purple-pulse overlay for the active execution path (Slice 8).
        <path
          d={path}
          fill="none"
          stroke="#8b5cf6"
          strokeWidth={4}
          strokeOpacity={0.5}
          className="pointer-events-none animate-pulse"
        />
      )}
    </>
  );
}
