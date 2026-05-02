"use client";

import { useEffect } from "react";
import {
  TriggerAuthContext,
  useRealtimeRunsWithTag,
} from "@trigger.dev/react-hooks";
import {
  ACTIVE_TRIGGER_STATUSES,
  useRunStore,
  type LiveNodeState,
} from "@/lib/store/run-store";
import { useCanvasStore } from "@/lib/store/canvas-store";

interface RunSubscriberProps {
  runId: string;
  accessToken: string;
}

/**
 * Mounted only while a run is active. Subscribes to every Trigger.dev run
 * sharing the `run:<id>` tag (orchestrator + workers) and projects each
 * one onto `useRunStore.liveNodeStates`. Unions `metadata.localNodes.*`
 * across all runs so RI (orchestrator-driven) and Response (worker-driven)
 * land in the same map (design-decisions §3).
 */
function SubscriberInner({ runId }: { runId: string }) {
  const { runs } = useRealtimeRunsWithTag(`run:${runId}`);
  const setLiveStates = useRunStore((s) => s.setLiveStates);
  const setLocked = useCanvasStore((s) => s.setLocked);
  const isRunActive = useRunStore((s) => s.isRunActive);
  const endRun = useRunStore((s) => s.endRun);

  useEffect(() => {
    if (!runs) return;

    const next: Record<string, LiveNodeState> = {};

    for (const run of runs) {
      const meta = (run.metadata ?? {}) as Record<string, unknown>;
      const isActive = ACTIVE_TRIGGER_STATUSES.has(run.status);

      // Workers carry "node:<nodeId>" tag.
      const nodeTag = run.tags.find((t: string) => t.startsWith("node:"));
      if (nodeTag) {
        const nodeId = nodeTag.slice("node:".length);
        const prev = next[nodeId] ?? {};
        next[nodeId] = {
          ...prev,
          status: (meta.status as LiveNodeState["status"]) ?? prev.status,
          output: meta.output ?? prev.output,
          error: (meta.error as LiveNodeState["error"]) ?? prev.error,
          triggerRunId: run.id,
          isWorkerActive: isActive,
        };
      }

      // Orchestrator + (sometimes) workers publish localNodes for RI/Response.
      const localNodes = meta.localNodes as
        | Record<string, { status?: string; output?: unknown; durationMs?: number }>
        | undefined;
      if (localNodes) {
        for (const [nodeId, snap] of Object.entries(localNodes)) {
          const prev = next[nodeId] ?? {};
          next[nodeId] = {
            ...prev,
            status: (snap.status as LiveNodeState["status"]) ?? prev.status,
            output: snap.output ?? prev.output,
            durationMs: snap.durationMs ?? prev.durationMs,
          };
        }
      }
    }

    setLiveStates(next);
  }, [runs, setLiveStates]);

  // Sync canvas-lock with run activity. The lock unlocks the canvas the
  // moment the realtime subscription reports zero active runs.
  useEffect(() => {
    setLocked(isRunActive);
    return () => setLocked(false);
  }, [isRunActive, setLocked]);

  // When the realtime stream reports every run terminal, end the run-side
  // store after a short grace period so the user sees the final state.
  useEffect(() => {
    if (!runs || runs.length === 0) return;
    const allTerminal = runs.every(
      (r) => !ACTIVE_TRIGGER_STATUSES.has(r.status),
    );
    if (!allTerminal) return;
    const t = setTimeout(() => endRun(), 800);
    return () => clearTimeout(t);
  }, [runs, endRun]);

  return null;
}

export function RunSubscriber({ runId, accessToken }: RunSubscriberProps) {
  return (
    <TriggerAuthContext.Provider value={{ accessToken }}>
      <SubscriberInner runId={runId} />
    </TriggerAuthContext.Provider>
  );
}
