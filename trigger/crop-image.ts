import { task, logger, metadata, wait } from "@trigger.dev/sdk/v3";
import ffmpegLib from "fluent-ffmpeg";
import { put } from "@vercel/blob";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Prisma } from "@prisma/client";
import { TASK_IDS } from "./lib/task-ids";
import type { WorkerPayload, ResolvedInput } from "./lib/types";
import { failExecution, succeedExecution } from "./lib/node-execution";
import { dispatchReadyDependents } from "./lib/dispatch";
import { loadRunContext } from "./lib/local-nodes";
import { CROP_IMAGE_HANDLES } from "@/lib/handles";
import { asNodeData } from "@/lib/types/workflow";

const MAX_ATTEMPTS = 2;
const MANDATORY_WAIT_SECONDS = 30; // TASK.md line 29-30 — non-negotiable

function pickScalarInput(inputs: WorkerPayload["inputs"], handleId: string): unknown {
  const slot = inputs[handleId];
  if (slot === undefined) return undefined;
  if (Array.isArray(slot)) return slot[0]?.value;
  return (slot as ResolvedInput).value;
}

function clampPct(n: unknown, fallback: number): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  if (v < 0) return 0;
  if (v > 100) return 100;
  return v;
}

async function fetchToBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch input image: HTTP ${res.status}`);
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

async function runFfmpegCrop(args: {
  inputPath: string;
  outputPath: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}): Promise<void> {
  const { inputPath, outputPath, xPct, yPct, wPct, hPct } = args;
  // FFmpeg expressions: iw/ih = input width/height. Floor to even integers
  // so the H.264 family of codecs doesn't reject odd dimensions later.
  const filter =
    `crop='floor(iw*${wPct}/100/2)*2':'floor(ih*${hPct}/100/2)*2':` +
    `'iw*${xPct}/100':'ih*${yPct}/100'`;

  await new Promise<void>((resolve, reject) => {
    ffmpegLib(inputPath)
      .videoFilter(filter)
      .outputOptions(["-frames:v 1"])
      .output(outputPath)
      .on("end", () => resolve())
      .on("error", (err) => reject(err))
      .run();
  });
}

/**
 * Crop Image worker. Per design-decisions §15:
 *   - retry maxAttempts: 2; queue concurrency 5
 *   - Mandatory `wait.for({ seconds: 30 })` AFTER the FFmpeg work
 *   - On terminal failure, the run function writes the failed row, runs
 *     the skip cascade, and finalizes the Run before rethrowing so
 *     Trigger.dev marks the task run as FAILED
 */
export const executeCropImage = task({
  id: TASK_IDS["crop-image"],
  maxDuration: 180,
  retry: { maxAttempts: MAX_ATTEMPTS },
  queue: { concurrencyLimit: 5 },
  run: async (payload: WorkerPayload, { ctx }) => {
    metadata.set("status", "running");
    metadata.set("nodeId", payload.nodeId);

    try {
      const inputUrl = pickScalarInput(payload.inputs, CROP_IMAGE_HANDLES.image);
      if (typeof inputUrl !== "string" || inputUrl.length === 0) {
        throw new Error("Crop Image: missing or invalid input image URL");
      }

      const manual = asNodeData(payload.nodeSnapshot, "crop-image").manual;
      const xPct = clampPct(pickScalarInput(payload.inputs, CROP_IMAGE_HANDLES.x), manual.x);
      const yPct = clampPct(pickScalarInput(payload.inputs, CROP_IMAGE_HANDLES.y), manual.y);
      const wPct = clampPct(pickScalarInput(payload.inputs, CROP_IMAGE_HANDLES.w), manual.w);
      const hPct = clampPct(pickScalarInput(payload.inputs, CROP_IMAGE_HANDLES.h), manual.h);

      const inputPath = join(tmpdir(), `${ctx.run.id}-in`);
      const outputPath = join(tmpdir(), `${ctx.run.id}-out.jpg`);
      try {
        const buffer = await fetchToBuffer(inputUrl);
        await writeFile(inputPath, buffer);

        logger.log("Cropping image", { xPct, yPct, wPct, hPct, inputUrl });
        await runFfmpegCrop({ inputPath, outputPath, xPct, yPct, wPct, hPct });

        const cropped = await readFile(outputPath);
        // Random-suffix the path so successive runs of the same node don't
        // collide; we keep the runId+nodeId prefix for traceability.
        const blob = await put(
          `crops/${payload.runId}/${payload.nodeId}.jpg`,
          cropped,
          {
            access: "public",
            contentType: "image/jpeg",
            addRandomSuffix: true,
          },
        );

        metadata.set("output", { url: blob.url });

        // TASK.md mandates a 30+ second artificial delay AFTER the work.
        // Trigger.dev's `wait.for` freezes the worker — the runtime
        // surfaces this as `WAITING`, which is what we use to keep the
        // pulsating glow going on the canvas.
        logger.log(`Sleeping ${MANDATORY_WAIT_SECONDS}s before completion`);
        await wait.for({ seconds: MANDATORY_WAIT_SECONDS });

        const inputsForHistory = payload.inputs as unknown as Prisma.InputJsonValue;
        await succeedExecution({
          runId: payload.runId,
          workflowId: payload.workflowId,
          nodeId: payload.nodeId,
          output: { url: blob.url } as unknown as Prisma.InputJsonValue,
          inputs: inputsForHistory,
        });
        metadata.set("status", "success");

        const runCtx = await loadRunContext(payload.runId);
        await dispatchReadyDependents({
          ...runCtx,
          completedNodeId: payload.nodeId,
          outcome: "success",
        });

        return { url: blob.url };
      } finally {
        await unlink(inputPath).catch(() => {});
        await unlink(outputPath).catch(() => {});
      }
    } catch (err) {
      const isTerminal = ctx.attempt.number >= MAX_ATTEMPTS;
      if (isTerminal) {
        const stack = err instanceof Error ? err.stack : undefined;
        const errorPayload = {
          code: "CROP_FAILED",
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
      // Rethrow so Trigger.dev applies retry semantics OR marks the run failed.
      throw err;
    }
  },
});
