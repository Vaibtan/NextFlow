import { logger, task } from "@trigger.dev/sdk/v3";

/**
 * Placeholder task that proves the Trigger.dev dev daemon picks up tasks in
 * `./trigger`. Slice 7 replaces this with the real orchestrator + workers.
 */
export const helloTask = task({
  id: "hello-world",
  maxDuration: 60,
  run: async (payload: { name?: string }) => {
    const greeting = `Hello, ${payload.name ?? "NextFlow"}!`;
    logger.log(greeting);
    return { greeting };
  },
});
