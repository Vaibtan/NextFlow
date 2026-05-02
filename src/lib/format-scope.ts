import type { RunScope } from "@/lib/schemas/run";

/**
 * Renders a `Run.scope` JSON value into a human-readable label for the
 * history sidebar:
 *   - full          → "Full Workflow"
 *   - single (1)    → "Single (<NodeName>)"
 *   - partial (N)   → "Partial (N nodes)"
 */
export function formatScope(
  scope: RunScope,
  nodeNamesById: Record<string, string> = {},
): string {
  if (scope.type === "full") return "Full Workflow";
  if (scope.type === "single") {
    const id = scope.nodeIds[0];
    if (!id) return "Single";
    const label = nodeNamesById[id] ?? prettyType(id);
    return `Single (${label})`;
  }
  return `Partial (${scope.nodeIds.length} nodes)`;
}

function prettyType(id: string): string {
  // Fallback when a node has been deleted since the run — id won't have a
  // friendly name, so we just truncate.
  return id.slice(0, 8);
}
