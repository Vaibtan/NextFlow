import { auth } from "@trigger.dev/sdk/v3";

/**
 * Mints a short-lived Trigger.dev Public Access Token scoped to a single
 * run's tag. Embedded in the `POST /api/runs` response so the canvas can
 * subscribe via Realtime without our server holding the secret key.
 *
 * Per design §3, the PAT covers the orchestrator + every worker child
 * run because they all share `run:<runId>`.
 */
export async function mintRunAccessToken(runId: string): Promise<string> {
  return auth.createPublicToken({
    scopes: {
      read: {
        // Reads any run (orchestrator + workers) tagged with this run id.
        tags: [`run:${runId}`],
      },
    },
    // 1h is plenty — runs typically finish in <2 minutes.
    expirationTime: "1h",
  });
}
