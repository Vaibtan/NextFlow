import type { NodeTypeId } from "@/lib/types/workflow";

/**
 * Stable Trigger.dev task IDs. Worker dispatch (`tasks.trigger(taskId,
 * payload, options)`) is keyed by these strings, which avoids the
 * circular import that direct module references would create
 * (dispatch → worker → dispatch).
 *
 * Local-only kinds (request-inputs, response) have empty task IDs because
 * they never run as Trigger.dev tasks (design-decisions §3).
 */
export const TASK_IDS: Record<NodeTypeId, string> = {
  "request-inputs": "",
  "crop-image": "execute-crop-image",
  gemini: "execute-gemini",
  response: "",
};

export const ORCHESTRATOR_TASK_ID = "execute-workflow";
