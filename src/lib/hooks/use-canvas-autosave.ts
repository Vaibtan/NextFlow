"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";
import type { Viewport } from "@xyflow/react";

const DEBOUNCE_MS = 500;

interface SaveSnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport: Viewport;
}

/**
 * Whole-document autosave hook (design-decisions §9). Subscribes to the
 * canvas store outside of React's render cycle so we don't re-arm the
 * timer on every component re-render.
 *
 * Strategy:
 *   - On any nodes/edges/viewport change, schedule a 500ms debounced PATCH
 *   - Skip while a node is mid-drag (`dragging: true`) — wait for drag end
 *   - On `beforeunload`, fire a synchronous keepalive PATCH so the latest
 *     edit doesn't die in the renderer's outbox (modern equivalent of
 *     `navigator.sendBeacon` with PATCH support, per §9)
 */
export function useCanvasAutosave(workflowId: string) {
  const lastSavedSerialRef = useRef<string>("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);

  // Capture initial snapshot as "already saved" so the hook doesn't
  // immediately send a no-op PATCH on mount.
  useEffect(() => {
    const { nodes, edges, viewport } = useCanvasStore.getState();
    lastSavedSerialRef.current = JSON.stringify({ nodes, edges, viewport });
  }, [workflowId]);

  useEffect(() => {
    const setSaveStatus = useCanvasStore.getState().setSaveStatus;

    const persist = async (snapshot: SaveSnapshot, serial: string) => {
      inFlightRef.current?.abort();
      const controller = new AbortController();
      inFlightRef.current = controller;

      setSaveStatus("saving");
      try {
        const res = await fetch(`/api/workflows/${workflowId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: serial,
          signal: controller.signal,
        });
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new Error(`HTTP ${res.status}${text ? ` — ${text}` : ""}`);
        }
        lastSavedSerialRef.current = serial;
        setSaveStatus("saved");
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") return;
        const message = err instanceof Error ? err.message : "Unknown error";
        setSaveStatus("error", message);
      }
    };

    const unsubscribe = useCanvasStore.subscribe((state, prev) => {
      // Bail when only UI/lifecycle state changed.
      const graphChanged =
        state.nodes !== prev.nodes ||
        state.edges !== prev.edges ||
        state.viewport !== prev.viewport;
      if (!graphChanged) return;

      // Defer until the in-progress drag finishes — saving every drag
      // tick wastes bandwidth and would race with the final position.
      const isDragging = state.nodes.some((n) => n.dragging === true);
      if (isDragging) return;

      const snapshot: SaveSnapshot = {
        nodes: state.nodes,
        edges: state.edges,
        viewport: state.viewport,
      };
      const serial = JSON.stringify(snapshot);
      if (serial === lastSavedSerialRef.current) return;

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void persist(snapshot, serial);
      }, DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
      inFlightRef.current?.abort();
    };
  }, [workflowId]);

  // beforeunload — fire-and-forget keepalive PATCH for the latest edit.
  useEffect(() => {
    const onBeforeUnload = () => {
      const { nodes, edges, viewport } = useCanvasStore.getState();
      const serial = JSON.stringify({ nodes, edges, viewport });
      if (serial === lastSavedSerialRef.current) return;
      // `keepalive` lets the request continue past page unload; PATCH is
      // supported (sendBeacon would force POST).
      void fetch(`/api/workflows/${workflowId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: serial,
        keepalive: true,
      });
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [workflowId]);
}
