import type { HandleType } from "@/lib/types/handles";
import {
  CROP_IMAGE_HANDLES,
  GEMINI_HANDLES,
  RESPONSE_HANDLES,
  REQUEST_INPUTS_FIELD_HANDLE_PREFIX,
} from "@/lib/handles";
import type { NodeTypeId, WorkflowNode } from "@/lib/types/workflow";
import { asNodeData } from "@/lib/types/workflow";

export interface TargetHandleSpec {
  type: HandleType;
  /** When true, the handle can accept N incoming edges (e.g. Gemini Image Vision). */
  multi: boolean;
  required?: boolean;
}

/**
 * Static target handles. RI has none (it's a source-only node).
 */
export const TARGET_HANDLE_REGISTRY: Record<NodeTypeId, Record<string, TargetHandleSpec>> = {
  "request-inputs": {},
  "crop-image": {
    [CROP_IMAGE_HANDLES.image]: { type: "image", multi: false, required: true },
    [CROP_IMAGE_HANDLES.x]: { type: "text", multi: false },
    [CROP_IMAGE_HANDLES.y]: { type: "text", multi: false },
    [CROP_IMAGE_HANDLES.w]: { type: "text", multi: false },
    [CROP_IMAGE_HANDLES.h]: { type: "text", multi: false },
  },
  gemini: {
    [GEMINI_HANDLES.prompt]: { type: "text", multi: false, required: true },
    [GEMINI_HANDLES.systemPrompt]: { type: "text", multi: false },
    [GEMINI_HANDLES.image]: { type: "image", multi: true },
    [GEMINI_HANDLES.video]: { type: "video", multi: false },
    [GEMINI_HANDLES.audio]: { type: "audio", multi: false },
    [GEMINI_HANDLES.file]: { type: "file", multi: false },
  },
  response: {
    [RESPONSE_HANDLES.result]: { type: "result", multi: false, required: true },
  },
};

/**
 * Static source handles. RI sources are dynamic (per-field) and resolved
 * on demand via `getSourceHandleType`.
 */
const SOURCE_HANDLE_REGISTRY: Record<NodeTypeId, Record<string, { type: HandleType }>> = {
  "request-inputs": {},
  "crop-image": { [CROP_IMAGE_HANDLES.out]: { type: "image" } },
  gemini: { [GEMINI_HANDLES.out]: { type: "text" } },
  response: {},
};

export function getTargetHandleSpec(
  nodeType: NodeTypeId | undefined,
  handleId: string | null | undefined,
): TargetHandleSpec | null {
  if (!nodeType || !handleId) return null;
  return TARGET_HANDLE_REGISTRY[nodeType][handleId] ?? null;
}

export function getSourceHandleType(
  node: WorkflowNode,
  handleId: string | null | undefined,
): HandleType | null {
  if (!handleId) return null;
  if (node.type === "request-inputs") {
    if (!handleId.startsWith(REQUEST_INPUTS_FIELD_HANDLE_PREFIX)) return null;
    const fieldId = handleId.slice(REQUEST_INPUTS_FIELD_HANDLE_PREFIX.length);
    const data = asNodeData(node.data, "request-inputs");
    const field = data.fields.find((f) => f.id === fieldId);
    if (!field) return null;
    return field.fieldType === "image" ? "image" : "text";
  }
  return node.type ? SOURCE_HANDLE_REGISTRY[node.type][handleId]?.type ?? null : null;
}
