import type { Edge, Node, Viewport } from "@xyflow/react";
import type { HandleType } from "./handles";

/** Node-type discriminator. Drives custom-node registration (Slice 4). */
export const NODE_TYPES = ["request-inputs", "crop-image", "gemini", "response"] as const;
export type NodeTypeId = (typeof NODE_TYPES)[number];

// -- Request-Inputs ---------------------------------------------------------

export type RequestInputsFieldType = "text" | "image";

export interface RequestInputsField {
  id: string; // cuid — stable across renames; used as React Flow handle id
  name: string; // user-editable label, e.g. "text_field" / "image_field_2"
  fieldType: RequestInputsFieldType;
  /** Manual value: text content for text_field, uploaded URL for image_field. */
  value: string;
}

export interface RequestInputsData {
  fields: RequestInputsField[];
}

// -- Crop Image -------------------------------------------------------------

export interface CropImageManual {
  /** All four are 0-100. Defaults: x=0, y=0, w=100, h=100 (no-op crop). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Optional manual URL override for the Input Image (rare). */
  imageUrl?: string;
}

export interface CropImageData {
  manual: CropImageManual;
}

// -- Gemini -----------------------------------------------------------------

export type GeminiModelId =
  | "gemini-3.1-pro"
  | "gemini-2.0-flash"
  | "gemini-1.5-pro"
  | "gemini-1.5-flash";

export interface GeminiSettings {
  temperature: number;
  topP: number;
  maxOutputTokens: number;
}

export interface GeminiData {
  model: GeminiModelId;
  /** Manual prompt — disabled when the Prompt input handle is connected. */
  prompt: string;
  systemPrompt: string;
  settings: GeminiSettings;
}

// -- Response ---------------------------------------------------------------

export interface ResponseData {
  /** Captured final result label (cosmetic, e.g., "marketing_post"). */
  label?: string;
}

// -- Discriminated union over node data ------------------------------------
//
// React Flow constrains node `data` to `Record<string, unknown>`. Plain
// discriminated unions DON'T satisfy that constraint, so each branch is
// intersected with the index signature explicitly.

type _DataBase = Record<string, unknown>;

export type WorkflowNodeData =
  | (_DataBase & { kind: "request-inputs"; fields: RequestInputsField[] })
  | (_DataBase & { kind: "crop-image"; manual: CropImageManual })
  | (_DataBase & {
      kind: "gemini";
      model: GeminiModelId;
      prompt: string;
      systemPrompt: string;
      settings: GeminiSettings;
    })
  | (_DataBase & { kind: "response"; label?: string });

/** React Flow node shape, narrowed to our type union. */
export type WorkflowNode = Node<WorkflowNodeData, NodeTypeId>;

/**
 * Narrow `data` to a specific kind. Each custom node component is
 * registered under its own `nodeTypes` key, so by the time a component
 * runs the cast is sound by construction; this helper just removes the
 * boilerplate type-narrowing inside each component.
 */
export function asNodeData<K extends WorkflowNodeData["kind"]>(
  data: unknown,
  _kind: K,
): Extract<WorkflowNodeData, { kind: K }> {
  return data as Extract<WorkflowNodeData, { kind: K }>;
}

// -- Edges ------------------------------------------------------------------

export type WorkflowEdgeData = _DataBase & {
  /** Source handle's type, captured for color-coding (cheap to derive at edit time). */
  type: HandleType;
};

export type WorkflowEdge = Edge<WorkflowEdgeData>;

// -- Whole workflow shape persisted in DB ----------------------------------

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport: Viewport;
}
