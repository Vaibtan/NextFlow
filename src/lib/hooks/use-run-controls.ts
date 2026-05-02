"use client";

import { useCallback, useTransition } from "react";
import { useRunStore } from "@/lib/store/run-store";
import { toast } from "@/lib/store/toast-store";
import type { CreateRunInput, CreateRunResponse, RunScope } from "@/lib/schemas/run";
import type { ApiErrorBody } from "@/lib/api-error";

interface UseRunControlsArgs {
  workflowId: string;
}

export function useRunControls({ workflowId }: UseRunControlsArgs) {
  const startRun = useRunStore((s) => s.startRun);
  const endRun = useRunStore((s) => s.endRun);
  const currentRunId = useRunStore((s) => s.currentRunId);
  const isRunActive = useRunStore((s) => s.isRunActive);
  const [isStarting, startTransition] = useTransition();

  const start = useCallback(
    (scope: RunScope) => {
      startTransition(async () => {
        try {
          const body: CreateRunInput = { workflowId, scope };
          const res = await fetch("/api/runs", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          const json = (await res.json()) as CreateRunResponse | ApiErrorBody;
          if (!res.ok || "error" in json) {
            const err = (json as ApiErrorBody).error;
            if (err?.code === "RUN_ALREADY_IN_FLIGHT") {
              toast({
                variant: "warning",
                title: "Run already in progress",
                description: err.message,
              });
            } else if (err?.code === "MISSING_UPSTREAM_OUTPUT") {
              toast({
                variant: "error",
                title: "Missing upstream output",
                description:
                  "Some required inputs have no value. Connect or fill them, then try again.",
              });
            } else {
              toast({
                variant: "error",
                title: "Couldn't start run",
                description: err?.message ?? `HTTP ${res.status}`,
              });
            }
            return;
          }
          const ok = json as CreateRunResponse;
          startRun({
            workflowId,
            runId: ok.runId,
            accessToken: ok.accessToken,
            orchestratorTriggerRunId: ok.orchestratorTriggerRunId,
          });
        } catch (err) {
          toast({
            variant: "error",
            title: "Couldn't start run",
            description: err instanceof Error ? err.message : "Network error",
          });
        }
      });
    },
    [workflowId, startRun],
  );

  const cancel = useCallback(() => {
    if (!currentRunId) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/runs/${currentRunId}/cancel`, {
          method: "POST",
        });
        if (!res.ok) {
          const json = (await res.json()) as ApiErrorBody;
          toast({
            variant: "error",
            title: "Cancel failed",
            description: json.error?.message ?? `HTTP ${res.status}`,
          });
          return;
        }
        // The realtime subscription will flip isRunActive to false when
        // all worker runs go terminal; we end the store-side state too so
        // the canvas unlocks immediately.
        endRun();
      } catch (err) {
        toast({
          variant: "error",
          title: "Cancel failed",
          description: err instanceof Error ? err.message : "Network error",
        });
      }
    });
  }, [currentRunId, endRun]);

  return { start, cancel, isRunActive, isStarting };
}
