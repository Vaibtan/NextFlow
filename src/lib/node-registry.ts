import type { LucideIcon } from "lucide-react";
import {
  Crop,
  Image as ImageIcon,
  Sparkles,
  Video,
  Mic,
  Volume2,
  Wand2,
  Layers,
  FileText,
  Brain,
} from "lucide-react";
import { createId } from "@paralleldrive/cuid2";
import type { NodeTypeId, WorkflowNode } from "@/lib/types/workflow";

export const PICKER_CATEGORIES = ["Recent", "Image", "Video", "Audio", "Others"] as const;
export type PickerCategory = (typeof PICKER_CATEGORIES)[number];

export interface PickerEntry {
  /** When `available`, this is a real `NodeTypeId`; otherwise a placeholder id. */
  id: string;
  label: string;
  description: string;
  category: Exclude<PickerCategory, "Recent">;
  icon: LucideIcon;
  status: "available" | "coming-soon";
  /** Constructs a fresh node at `position` — present iff `status === "available"`. */
  create?: (position: { x: number; y: number }) => WorkflowNode;
}

// -- Factories --------------------------------------------------------------

function newId(): string {
  return createId();
}

export function createCropImageNode(position: { x: number; y: number }): WorkflowNode {
  return {
    id: newId(),
    type: "crop-image",
    position,
    data: {
      kind: "crop-image",
      manual: { x: 0, y: 0, w: 100, h: 100 },
    },
  };
}

export function createGeminiNode(position: { x: number; y: number }): WorkflowNode {
  return {
    id: newId(),
    type: "gemini",
    position,
    data: {
      kind: "gemini",
      model: "gemini-3.1-pro",
      prompt: "",
      systemPrompt: "",
      settings: { temperature: 0.7, topP: 0.95, maxOutputTokens: 2048 },
    },
  };
}

// -- Registry ---------------------------------------------------------------

export const NODE_REGISTRY: PickerEntry[] = [
  // Available (functional) nodes
  {
    id: "crop-image" satisfies NodeTypeId,
    label: "Crop Image",
    description: "Crop an image to a percentage-based bounding box.",
    category: "Image",
    icon: Crop,
    status: "available",
    create: createCropImageNode,
  },
  {
    id: "gemini" satisfies NodeTypeId,
    label: "Gemini 3.1 Pro",
    description: "Run a Gemini 3.1 Pro prompt with optional vision/audio/video inputs.",
    category: "Others",
    icon: Sparkles,
    status: "available",
    create: createGeminiNode,
  },

  // Coming-soon placeholders (rendered disabled with a tooltip)
  {
    id: "flux-2-pro",
    label: "FLUX 2 Pro",
    description: "Text-to-image and image-to-image generation.",
    category: "Image",
    icon: ImageIcon,
    status: "coming-soon",
  },
  {
    id: "background-remove",
    label: "Remove Background",
    description: "Detect the subject and erase the background.",
    category: "Image",
    icon: Layers,
    status: "coming-soon",
  },
  {
    id: "sora-2",
    label: "Sora 2",
    description: "Text-to-video generation.",
    category: "Video",
    icon: Video,
    status: "coming-soon",
  },
  {
    id: "video-trim",
    label: "Video Trim",
    description: "Trim a video clip to a time range.",
    category: "Video",
    icon: Wand2,
    status: "coming-soon",
  },
  {
    id: "speech-to-text",
    label: "Speech to Text",
    description: "Transcribe an audio clip.",
    category: "Audio",
    icon: Mic,
    status: "coming-soon",
  },
  {
    id: "text-to-speech",
    label: "Text to Speech",
    description: "Synthesize speech from a text prompt.",
    category: "Audio",
    icon: Volume2,
    status: "coming-soon",
  },
  {
    id: "claude",
    label: "Claude Sonnet",
    description: "Run an Anthropic Claude prompt.",
    category: "Others",
    icon: Brain,
    status: "coming-soon",
  },
  {
    id: "summarize",
    label: "Summarize",
    description: "Compress a long document into a short summary.",
    category: "Others",
    icon: FileText,
    status: "coming-soon",
  },
];

export function findEntry(id: string): PickerEntry | undefined {
  return NODE_REGISTRY.find((e) => e.id === id);
}
