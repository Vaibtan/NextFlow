import { z } from "zod";

export const runScopeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("full") }),
  z.object({
    type: z.literal("single"),
    nodeIds: z.array(z.string().min(1)).length(1),
  }),
  z.object({
    type: z.literal("partial"),
    nodeIds: z.array(z.string().min(1)).min(2),
  }),
]);
export type RunScope = z.infer<typeof runScopeSchema>;

export const createRunSchema = z.object({
  workflowId: z.string().min(1),
  scope: runScopeSchema,
});
export type CreateRunInput = z.infer<typeof createRunSchema>;

export interface CreateRunResponse {
  runId: string;
  accessToken: string;
  orchestratorTriggerRunId: string;
}
