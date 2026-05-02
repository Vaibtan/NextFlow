import type { Connection, Edge } from "@xyflow/react";
import type { WorkflowNode } from "@/lib/types/workflow";
import { handleTypesAreCompatible } from "@/lib/types/handles";
import { getSourceHandleType, getTargetHandleSpec } from "@/lib/handle-registry";
import { wouldCreateCycle } from "@/lib/dag";

interface ValidatorContext {
  nodes: ReadonlyArray<WorkflowNode>;
  edges: ReadonlyArray<Edge>;
}

/**
 * Returns `true` iff the proposed connection is allowed under the
 * Slice 4 rules:
 *   - Both endpoints exist and reference known handles
 *   - Source/target handle types are compatible (`result` accepts any source)
 *   - Target's `multi` flag is honored (single-target rejects 2nd edge)
 *   - The new edge wouldn't introduce a cycle
 */
export function validateConnection(
  connection: Connection | Edge,
  ctx: ValidatorContext,
): boolean {
  const { source, target, sourceHandle, targetHandle } = connection;
  if (!source || !target) return false;
  if (source === target) return false;

  const sourceNode = ctx.nodes.find((n) => n.id === source);
  const targetNode = ctx.nodes.find((n) => n.id === target);
  if (!sourceNode || !targetNode) return false;

  const sourceType = getSourceHandleType(sourceNode, sourceHandle);
  if (!sourceType) return false;

  const targetSpec = getTargetHandleSpec(targetNode.type, targetHandle);
  if (!targetSpec) return false;

  if (!handleTypesAreCompatible(sourceType, targetSpec.type)) return false;

  // Reject any exact duplicate (same source + sourceHandle + target + targetHandle).
  // React Flow's `addEdge` helper also dedupes on this 4-tuple, but enforcing
  // it here means `isValidConnection` gives the user the correct visual reject
  // feedback during drag instead of a silent dedup at drop.
  const isExactDuplicate = ctx.edges.some(
    (e) =>
      e.source === source &&
      e.sourceHandle === sourceHandle &&
      e.target === target &&
      e.targetHandle === targetHandle,
  );
  if (isExactDuplicate) return false;

  // Single-input handle: reject if it already has any incoming edge.
  if (!targetSpec.multi) {
    const occupied = ctx.edges.some(
      (e) => e.target === target && e.targetHandle === targetHandle,
    );
    if (occupied) return false;
  }

  if (wouldCreateCycle(source, target, ctx.edges)) return false;

  return true;
}
