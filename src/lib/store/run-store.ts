"use client";

import { create } from "zustand";

/**
 * Per-node live state during an active run. Updated by `RunSubscriber`
 * (Trigger.dev Realtime adapter). Cleared when `endRun()` runs.
 */
export interface LiveNodeState {
  /** From `metadata.status` (worker) or `metadata.localNodes.<id>.status` (RI/Response). */
  status?: "running" | "success" | "failed" | "skipped";
  /** Latest worker output payload (Crop: { url }; Gemini: { text }; etc.). */
  output?: unknown;
  /** Per-node error envelope. */
  error?: { code: string; message: string } | undefined;
  /** Worker child-run id (used for the per-Gemini stream subscription). */
  triggerRunId?: string;
  /**
   * `true` while the Trigger.dev run is in an active status
   * (PENDING_VERSION / QUEUED / DEQUEUED / EXECUTING / WAITING /
   * REATTEMPTING). Drives the pulsating-glow class.
   */
  isWorkerActive?: boolean;
  /** Accumulated Gemini token stream (for inline preview). */
  streamedText?: string;
  /** Final duration (ms), once the worker reports completion. */
  durationMs?: number;
}

interface RunState {
  workflowId: string | null;
  currentRunId: string | null;
  accessToken: string | null;
  orchestratorTriggerRunId: string | null;
  liveNodeStates: Record<string, LiveNodeState>;
  isRunActive: boolean;
}

interface RunActions {
  startRun: (data: {
    workflowId: string;
    runId: string;
    accessToken: string;
    orchestratorTriggerRunId: string;
  }) => void;
  endRun: () => void;
  /** Replace the entire `liveNodeStates` map (subscriber writes). */
  setLiveStates: (next: Record<string, LiveNodeState>) => void;
  /** Patch a single node's streamed-text accumulator. */
  setStreamedText: (nodeId: string, text: string) => void;
}

const INITIAL: RunState = {
  workflowId: null,
  currentRunId: null,
  accessToken: null,
  orchestratorTriggerRunId: null,
  liveNodeStates: {},
  isRunActive: false,
};

export const useRunStore = create<RunState & RunActions>()((set) => ({
  ...INITIAL,
  startRun: ({ workflowId, runId, accessToken, orchestratorTriggerRunId }) =>
    set({
      workflowId,
      currentRunId: runId,
      accessToken,
      orchestratorTriggerRunId,
      liveNodeStates: {},
      isRunActive: true,
    }),
  endRun: () => set({ ...INITIAL }),
  setLiveStates: (next) =>
    set((state) => ({
      liveNodeStates: next,
      // Run is "active" iff at least one subscribed Trigger run is in an
      // active status. The subscriber pre-computes `isWorkerActive` per
      // node, so summing here is cheap.
      isRunActive:
        state.currentRunId !== null &&
        Object.values(next).some(
          (v) =>
            v.isWorkerActive === true ||
            v.status === "running" ||
            v.status === undefined,
        ),
    })),
  setStreamedText: (nodeId, text) =>
    set((state) => ({
      liveNodeStates: {
        ...state.liveNodeStates,
        [nodeId]: { ...(state.liveNodeStates[nodeId] ?? {}), streamedText: text },
      },
    })),
}));

/**
 * Trigger.dev run statuses considered "active" — the canvas keeps the
 * glow + canvas-lock on while at least one tagged run is in this set.
 * `WAITING` is included because Crop Image uses `wait.for(30s)` and we
 * don't want the glow to stop during the artificial delay.
 */
export const ACTIVE_TRIGGER_STATUSES = new Set([
  "PENDING_VERSION",
  "QUEUED",
  "DEQUEUED",
  "EXECUTING",
  "WAITING",
  "REATTEMPTING",
  "FROZEN",
]);
