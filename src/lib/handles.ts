/**
 * Stable string IDs for static (non-dynamic) handles. Dynamic handles on
 * Request-Inputs use the `field:<fieldId>` convention (see §5b).
 *
 * Edge `sourceHandle` / `targetHandle` references resolve to one of these.
 */

export const CROP_IMAGE_HANDLES = {
  image: "image-in",
  x: "x-in",
  y: "y-in",
  w: "w-in",
  h: "h-in",
  out: "image-out",
} as const;

export const GEMINI_HANDLES = {
  prompt: "prompt-in",
  systemPrompt: "system-prompt-in",
  image: "image-in",
  video: "video-in",
  audio: "audio-in",
  file: "file-in",
  out: "response-out",
} as const;

export const RESPONSE_HANDLES = {
  result: "result-in",
} as const;

export const REQUEST_INPUTS_FIELD_HANDLE_PREFIX = "field:";
export function fieldHandleId(fieldId: string): string {
  return `${REQUEST_INPUTS_FIELD_HANDLE_PREFIX}${fieldId}`;
}
