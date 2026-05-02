import { task, logger, metadata } from "@trigger.dev/sdk/v3";
import { GoogleGenerativeAI, type Part } from "@google/generative-ai";
import type { Prisma } from "@prisma/client";
import { TASK_IDS } from "./lib/task-ids";
import { STREAM_KEYS } from "./streams";
import type { WorkerPayload, ResolvedInput } from "./lib/types";
import { failExecution, succeedExecution } from "./lib/node-execution";
import { dispatchReadyDependents } from "./lib/dispatch";
import { loadRunContext } from "./lib/local-nodes";
import { GEMINI_HANDLES } from "@/lib/handles";
import { asNodeData } from "@/lib/types/workflow";

const MAX_ATTEMPTS = 1;

function pickScalar(inputs: WorkerPayload["inputs"], handleId: string): string | undefined {
  const slot = inputs[handleId];
  if (slot === undefined) return undefined;
  if (Array.isArray(slot)) {
    const v = slot[0]?.value;
    return typeof v === "string" ? v : undefined;
  }
  const v = (slot as ResolvedInput).value;
  return typeof v === "string" ? v : undefined;
}

function pickList(inputs: WorkerPayload["inputs"], handleId: string): string[] {
  const slot = inputs[handleId];
  if (slot === undefined) return [];
  const arr = Array.isArray(slot) ? slot : [slot as ResolvedInput];
  return arr
    .map((r) => r.value)
    .filter((v): v is string => typeof v === "string" && v.length > 0);
}

async function urlToInlinePart(url: string): Promise<Part> {
  // Gemini Vision: TASK + design-decisions §6 require inline base64
  // (URL fetch isn't supported on the Gemini API for these mime types).
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image fetch failed: HTTP ${res.status} for ${url}`);
  const ab = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") ?? "image/jpeg";
  return {
    inlineData: {
      mimeType,
      data: Buffer.from(ab).toString("base64"),
    },
  };
}

/**
 * Gemini worker. Per design-decisions §15:
 *   - retry maxAttempts: 1 (most failures are deterministic API errors)
 *   - queue concurrencyLimit: 3
 *   - Streams tokens via `metadata.stream(STREAM_KEYS.geminiResponse, …)` —
 *     the canvas subscribes via `useRealtimeRunWithStreams` and accumulates
 *     chunks into the inline response area.
 */
export const executeGemini = task({
  id: TASK_IDS.gemini,
  maxDuration: 240,
  retry: { maxAttempts: MAX_ATTEMPTS },
  queue: { concurrencyLimit: 3 },
  run: async (payload: WorkerPayload, { ctx }) => {
    metadata.set("status", "running");
    metadata.set("nodeId", payload.nodeId);

    try {
      const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");

      const data = asNodeData(payload.nodeSnapshot, "gemini");
      const prompt = pickScalar(payload.inputs, GEMINI_HANDLES.prompt) ?? "";
      const systemPrompt = pickScalar(payload.inputs, GEMINI_HANDLES.systemPrompt) ?? "";
      if (!prompt.trim()) {
        throw new Error("Gemini: prompt is empty after input resolution");
      }

      const imageUrls = pickList(payload.inputs, GEMINI_HANDLES.image);
      const imageParts: Part[] = await Promise.all(
        imageUrls.map((url) => urlToInlinePart(url)),
      );

      // Translate our internal model id to the SDK's canonical name. Until
      // Gemini 3.x ships in @google/generative-ai, point at 1.5-pro under
      // the hood — UI label still reads "Gemini 3.1 Pro" per spec.
      const sdkModelName =
        data.model === "gemini-3.1-pro" ? "gemini-1.5-pro" : data.model;

      const client = new GoogleGenerativeAI(apiKey);
      const model = client.getGenerativeModel({
        model: sdkModelName,
        systemInstruction: systemPrompt || undefined,
        generationConfig: {
          temperature: data.settings.temperature,
          topP: data.settings.topP,
          maxOutputTokens: data.settings.maxOutputTokens,
        },
      });

      const result = await model.generateContentStream({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }, ...imageParts],
          },
        ],
      });

      // Wrap the model's chunk stream as an async iterable of plain text
      // tokens so the Realtime stream surface is a simple `string[]`.
      const tokenStream = (async function* () {
        for await (const chunk of result.stream) {
          const t = chunk.text();
          if (t) yield t;
        }
      })();

      const wrapped = await metadata.stream(STREAM_KEYS.geminiResponse, tokenStream);
      let fullText = "";
      for await (const token of wrapped) {
        fullText += token;
      }

      metadata.set("output", { text: fullText });
      await succeedExecution({
        runId: payload.runId,
        workflowId: payload.workflowId,
        nodeId: payload.nodeId,
        output: { text: fullText } as unknown as Prisma.InputJsonValue,
        inputs: payload.inputs as unknown as Prisma.InputJsonValue,
      });
      metadata.set("status", "success");

      const runCtx = await loadRunContext(payload.runId);
      await dispatchReadyDependents({
        ...runCtx,
        completedNodeId: payload.nodeId,
        outcome: "success",
      });

      logger.log("Gemini complete", { length: fullText.length });
      return { text: fullText };
    } catch (err) {
      const isTerminal = ctx.attempt.number >= MAX_ATTEMPTS;
      if (isTerminal) {
        const stack = err instanceof Error ? err.stack : undefined;
        const errorPayload = {
          code: "GEMINI_FAILED",
          message: err instanceof Error ? err.message : String(err),
          ...(stack ? { stack } : {}),
        };
        metadata.set("status", "failed");
        metadata.set("error", errorPayload);
        await failExecution({
          runId: payload.runId,
          workflowId: payload.workflowId,
          nodeId: payload.nodeId,
          error: errorPayload,
          inputs: payload.inputs as unknown as Prisma.InputJsonValue,
        });
        const runCtx = await loadRunContext(payload.runId);
        await dispatchReadyDependents({
          ...runCtx,
          completedNodeId: payload.nodeId,
          outcome: "failed",
        });
      }
      throw err;
    }
  },
});
