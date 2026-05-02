/**
 * Stream key constants used by the Gemini worker (server-side
 * `metadata.stream()`) and the canvas client (`useRealtimeRunWithStreams`).
 *
 * Per design-decisions §3, the canvas subscribes to these via tagged
 * Realtime so token chunks fan out into the inline node response area.
 */
export const STREAM_KEYS = {
  /** Per-Gemini-worker streamed tokens. The full text is reconstructed
   *  client-side as `streams.geminiResponse?.join("")`. */
  geminiResponse: "gemini-response",
} as const;

export type GeminiStreamShape = { [STREAM_KEYS.geminiResponse]: string };
