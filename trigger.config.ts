import { defineConfig } from "@trigger.dev/sdk/v3";
import { ffmpeg } from "@trigger.dev/build/extensions/core";
import { prismaExtension } from "@trigger.dev/build/extensions/prisma";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_replace_me",
  runtime: "node",
  logLevel: "log",
  maxDuration: 600,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 1,
      minTimeoutInMs: 1_000,
      maxTimeoutInMs: 10_000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["./trigger"],
  build: {
    // Crop Image worker uses `fluent-ffmpeg`; this build extension drops
    // the ffmpeg binary into the deployed task image so the worker can
    // shell out at runtime.
    extensions: [
      ffmpeg(),
      prismaExtension({
        schema: "prisma/schema.prisma",
      }),
    ],
  },
});
