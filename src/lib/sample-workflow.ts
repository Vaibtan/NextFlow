import { createId } from "@paralleldrive/cuid2";
import type {
  WorkflowGraph,
  WorkflowNode,
  WorkflowEdge,
  RequestInputsField,
} from "@/lib/types/workflow";
import {
  CROP_IMAGE_HANDLES,
  GEMINI_HANDLES,
  RESPONSE_HANDLES,
  fieldHandleId,
} from "@/lib/handles";

/**
 * Builds the canonical Galaxy.ai-style sample workflow described in
 * TASK.md "Required Sample Workflow". Positions chosen to roughly mirror
 * `ref_image_1.png`'s layered layout:
 *
 *   Layer 0       Layer 1            Layer 2     Layer 3        Layer 4
 *   ─────────────────────────────────────────────────────────────────────
 *   Request-      ── Crop #1 ─────────────────╮
 *   Inputs        ── Crop #2 ─────────────────┤
 *                 └─ Gemini #1 ── Gemini #2 ──┴─ Final Gemini ── Response
 *
 * IDs are freshly generated each call so this can be invoked any number of
 * times to create independent sample-workflow rows ("Try the Sample" CTA
 * after a delete, or a new sign-up's first-time seed).
 */
export function buildSampleWorkflow(): WorkflowGraph {
  const ids = {
    ri: createId(),
    crop1: createId(),
    crop2: createId(),
    g1: createId(),
    g2: createId(),
    gFinal: createId(),
    response: createId(),
    textField: createId(),
    imageField: createId(),
  };

  const textField: RequestInputsField = {
    id: ids.textField,
    name: "text_field",
    fieldType: "text",
    value:
      "Product: Wireless Bluetooth Headphones. Features: Noise cancellation, 30-hour battery, foldable design.",
  };
  const imageField: RequestInputsField = {
    id: ids.imageField,
    name: "image_field",
    // Pre-populated so the Slice 8 headline demo runs end-to-end without a
    // manual upload step. The Slice 6 Transloadit upload control overwrites
    // this when the reviewer chooses their own product photo.
    fieldType: "image",
    value:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1024&q=80",
  };

  const requestInputs: WorkflowNode = {
    id: ids.ri,
    type: "request-inputs",
    position: { x: 60, y: 240 },
    data: {
      kind: "request-inputs",
      fields: [textField, imageField],
    },
    deletable: false,
  };

  const cropDefaults = (overrides: { x: number; y: number; w: number; h: number }) => ({
    kind: "crop-image" as const,
    manual: { x: overrides.x, y: overrides.y, w: overrides.w, h: overrides.h },
  });

  const crop1: WorkflowNode = {
    id: ids.crop1,
    type: "crop-image",
    position: { x: 380, y: 40 },
    data: cropDefaults({ x: 20, y: 20, w: 60, h: 60 }),
  };

  const crop2: WorkflowNode = {
    id: ids.crop2,
    type: "crop-image",
    position: { x: 380, y: 460 },
    data: cropDefaults({ x: 0, y: 0, w: 100, h: 50 }),
  };

  const geminiSettings = { temperature: 0.7, topP: 0.95, maxOutputTokens: 2048 };

  const g1: WorkflowNode = {
    id: ids.g1,
    type: "gemini",
    position: { x: 380, y: 240 },
    data: {
      kind: "gemini",
      model: "gemini-3.1-pro",
      prompt: "",
      systemPrompt:
        "You are a marketing copywriter. Write a one-paragraph product description.",
      settings: geminiSettings,
    },
  };

  const g2: WorkflowNode = {
    id: ids.g2,
    type: "gemini",
    position: { x: 700, y: 240 },
    data: {
      kind: "gemini",
      model: "gemini-3.1-pro",
      prompt: "",
      systemPrompt:
        "Condense the following product description into a tweet-length hook (under 240 characters).",
      settings: geminiSettings,
    },
  };

  const gFinal: WorkflowNode = {
    id: ids.gFinal,
    type: "gemini",
    position: { x: 1020, y: 240 },
    data: {
      kind: "gemini",
      model: "gemini-3.1-pro",
      prompt: "",
      systemPrompt:
        "You are a social media manager. Combine the tweet hook and the two product crops into a final marketing post.",
      settings: geminiSettings,
    },
  };

  const response: WorkflowNode = {
    id: ids.response,
    type: "response",
    position: { x: 1340, y: 240 },
    data: {
      kind: "response",
      label: "marketing_post",
    },
    deletable: false,
  };

  const mkEdge = (
    source: string,
    sourceHandle: string,
    target: string,
    targetHandle: string,
    type: "text" | "image" | "result",
  ): WorkflowEdge => ({
    id: createId(),
    source,
    target,
    sourceHandle,
    targetHandle,
    type: "animated", // routes through AnimatedEdge for color-coded stroke
    data: { type },
    animated: true,
  });

  const edges: WorkflowEdge[] = [
    // RI.image_field fans out to both crops
    mkEdge(ids.ri, fieldHandleId(ids.imageField), ids.crop1, CROP_IMAGE_HANDLES.image, "image"),
    mkEdge(ids.ri, fieldHandleId(ids.imageField), ids.crop2, CROP_IMAGE_HANDLES.image, "image"),
    // RI.text_field → Gemini #1 prompt
    mkEdge(ids.ri, fieldHandleId(ids.textField), ids.g1, GEMINI_HANDLES.prompt, "text"),
    // Gemini #1 → Gemini #2 prompt
    mkEdge(ids.g1, GEMINI_HANDLES.out, ids.g2, GEMINI_HANDLES.prompt, "text"),
    // Crop #1, Crop #2 → Final Gemini Image (Vision) (multi)
    mkEdge(ids.crop1, CROP_IMAGE_HANDLES.out, ids.gFinal, GEMINI_HANDLES.image, "image"),
    mkEdge(ids.crop2, CROP_IMAGE_HANDLES.out, ids.gFinal, GEMINI_HANDLES.image, "image"),
    // Gemini #2 → Final Gemini prompt
    mkEdge(ids.g2, GEMINI_HANDLES.out, ids.gFinal, GEMINI_HANDLES.prompt, "text"),
    // Final Gemini → Response
    mkEdge(ids.gFinal, GEMINI_HANDLES.out, ids.response, RESPONSE_HANDLES.result, "result"),
  ];

  const nodes: WorkflowNode[] = [requestInputs, crop1, g1, crop2, g2, gFinal, response];

  return {
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 0.7 },
  };
}
