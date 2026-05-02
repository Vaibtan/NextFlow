"use client";

import { useEffect } from "react";
import {
  TriggerAuthContext,
  useRealtimeRunWithStreams,
} from "@trigger.dev/react-hooks";
import { useRunStore } from "@/lib/store/run-store";
import { STREAM_KEYS } from "../../../trigger/streams";
import type { executeGemini } from "../../../trigger/gemini";

/**
 * Subscribes to the per-Gemini-worker stream for `childRunId` and pipes
 * accumulated tokens into `useRunStore.streamedText[nodeId]`. Mounted
 * only when (a) a run is active, (b) the Gemini node has been claimed
 * (we know its child run id), and (c) we have an accessToken.
 */
function StreamWatcherInner({
  nodeId,
  childRunId,
}: {
  nodeId: string;
  childRunId: string;
}) {
  const { streams } = useRealtimeRunWithStreams<
    typeof executeGemini,
    Record<typeof STREAM_KEYS.geminiResponse, string>
  >(childRunId);
  const setStreamedText = useRunStore((s) => s.setStreamedText);

  const tokens = streams?.[STREAM_KEYS.geminiResponse];
  const text = Array.isArray(tokens) ? tokens.join("") : "";

  useEffect(() => {
    if (text) setStreamedText(nodeId, text);
  }, [text, nodeId, setStreamedText]);

  return null;
}

export function GeminiStreamWatcher({ nodeId }: { nodeId: string }) {
  const accessToken = useRunStore((s) => s.accessToken);
  const childRunId = useRunStore((s) => s.liveNodeStates[nodeId]?.triggerRunId);

  if (!accessToken || !childRunId) return null;

  return (
    <TriggerAuthContext.Provider value={{ accessToken }}>
      <StreamWatcherInner nodeId={nodeId} childRunId={childRunId} />
    </TriggerAuthContext.Provider>
  );
}
