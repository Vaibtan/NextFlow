import { createId } from "@paralleldrive/cuid2";
import type {
  WorkflowGraph,
  WorkflowNode,
  RequestInputsField,
} from "@/lib/types/workflow";

/**
 * Build the seed graph for a freshly-created workflow:
 * Request-Inputs (left) and Response (right), no edges.
 *
 * Both pre-placed nodes are non-deletable in the canvas (TASK.md line 61);
 * the deletable-node check is enforced in `useCanvasStore` (Slice 5).
 *
 * Field IDs are cuids so they survive renames AND export/import remapping
 * (design-decisions §11d: per-RI-node fieldIdMap).
 */
export function buildBlankWorkflow(): WorkflowGraph {
  const requestInputsId = createId();
  const responseId = createId();

  const defaultTextField: RequestInputsField = {
    id: createId(),
    name: "text_field",
    fieldType: "text",
    value: "",
  };

  const requestInputs: WorkflowNode = {
    id: requestInputsId,
    type: "request-inputs",
    position: { x: 60, y: 200 },
    data: {
      kind: "request-inputs",
      fields: [defaultTextField],
    },
    deletable: false,
  };

  const response: WorkflowNode = {
    id: responseId,
    type: "response",
    position: { x: 760, y: 200 },
    data: {
      kind: "response",
    },
    deletable: false,
  };

  return {
    nodes: [requestInputs, response],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}
