import { createId } from "@paralleldrive/cuid2";
import {
  REQUEST_INPUTS_FIELD_HANDLE_PREFIX,
  fieldHandleId,
} from "@/lib/handles";
import type {
  RequestInputsField,
  WorkflowEdge,
  WorkflowNode,
} from "@/lib/types/workflow";

/**
 * Remaps every id in an exported workflow so the import lands cleanly
 * even if the source workflow still exists in the same database.
 *
 * Per design-decisions §11d, this requires a NESTED map:
 *   - `nodeIdMap`: oldNodeId → newNodeId (every node)
 *   - per Request-Inputs node, a `fieldIdMap`: oldFieldId → newFieldId
 *
 * Edge handle ids fall into two cases:
 *   - RI source handles `field:<oldFieldId>` go through the owning RI
 *     node's per-node fieldIdMap.
 *   - Static handle ids (Crop's "image-in", Gemini's "prompt-in", etc.)
 *     are static strings and pass through verbatim.
 */
export function remapForImport(args: {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const { nodes, edges } = args;

  const nodeIdMap = new Map<string, string>();
  const fieldIdMapByNewNodeId = new Map<string, Map<string, string>>();

  const remappedNodes: WorkflowNode[] = nodes.map((node) => {
    const newId = createId();
    nodeIdMap.set(node.id, newId);

    if (node.type === "request-inputs") {
      const data = node.data as { kind: "request-inputs"; fields: RequestInputsField[] };
      const fieldIdMap = new Map<string, string>();
      const newFields: RequestInputsField[] = data.fields.map((f) => {
        const nf = createId();
        fieldIdMap.set(f.id, nf);
        return { ...f, id: nf };
      });
      fieldIdMapByNewNodeId.set(newId, fieldIdMap);
      return {
        ...node,
        id: newId,
        data: { ...data, fields: newFields },
      } satisfies WorkflowNode;
    }

    return { ...node, id: newId } satisfies WorkflowNode;
  });

  const remappedEdges: WorkflowEdge[] = edges.flatMap((edge) => {
    const newSource = nodeIdMap.get(edge.source);
    const newTarget = nodeIdMap.get(edge.target);
    if (!newSource || !newTarget) return []; // dangling edge — drop

    const newSourceHandle = remapSourceHandle({
      sourceHandle: edge.sourceHandle ?? null,
      newSourceNodeId: newSource,
      fieldIdMapByNewNodeId,
    });

    return [
      {
        ...edge,
        id: createId(),
        source: newSource,
        target: newTarget,
        sourceHandle: newSourceHandle,
        // Target handles are static across our 4 node types, so they pass
        // through unchanged.
        targetHandle: edge.targetHandle ?? null,
      } satisfies WorkflowEdge,
    ];
  });

  return { nodes: remappedNodes, edges: remappedEdges };
}

function remapSourceHandle(args: {
  sourceHandle: string | null;
  newSourceNodeId: string;
  fieldIdMapByNewNodeId: Map<string, Map<string, string>>;
}): string | null {
  const { sourceHandle, newSourceNodeId, fieldIdMapByNewNodeId } = args;
  if (!sourceHandle) return null;
  if (!sourceHandle.startsWith(REQUEST_INPUTS_FIELD_HANDLE_PREFIX)) {
    return sourceHandle;
  }
  const oldFieldId = sourceHandle.slice(REQUEST_INPUTS_FIELD_HANDLE_PREFIX.length);
  const fieldMap = fieldIdMapByNewNodeId.get(newSourceNodeId);
  const newFieldId = fieldMap?.get(oldFieldId);
  if (!newFieldId) return null; // RI's field was missing — drop the edge
  return fieldHandleId(newFieldId);
}
