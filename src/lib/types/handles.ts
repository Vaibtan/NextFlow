/**
 * Handle type taxonomy (design-decisions §5a).
 *
 * Every source/target handle in the canvas carries one of these types in its
 * React Flow `data`. `isValidConnection` rejects mismatches before the edge
 * lands. The `result` type is a special sink owned by the Response node and
 * accepts ANY source type — it represents "the final workflow result."
 */
export const HANDLE_TYPES = ["text", "image", "video", "audio", "file", "result"] as const;
export type HandleType = (typeof HANDLE_TYPES)[number];

/** Edge stroke palette, keyed by source-handle type (matches ref_image_2.png). */
export const EDGE_COLOR: Record<HandleType, string> = {
  text: "#f59e0b", // orange
  image: "#3b82f6", // blue
  video: "#a855f7", // purple
  audio: "#ec4899", // pink
  file: "#6b7280", // neutral
  result: "#22c55e", // green (only used for edges INTO Response)
};

export function colorForType(type: HandleType): string {
  return EDGE_COLOR[type];
}

/** True when an edge from `source` can land on a target of type `target`. */
export function handleTypesAreCompatible(source: HandleType, target: HandleType): boolean {
  if (target === "result") return true; // Response sink accepts any source
  return source === target;
}
