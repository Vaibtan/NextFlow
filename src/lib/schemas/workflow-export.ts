import { z } from "zod";
import { workflowGraphSchema } from "./workflow";

/**
 * Wire format for `/api/workflows/:id/export` and `/api/workflows/import`.
 * `schemaVersion` lets us evolve the format later without breaking older
 * exported files.
 */
export const workflowExportSchema = z.object({
  schemaVersion: z.literal("1"),
  workflow: z.object({
    name: z.string().min(1).max(120),
    nodes: workflowGraphSchema.shape.nodes,
    edges: workflowGraphSchema.shape.edges,
    viewport: workflowGraphSchema.shape.viewport,
  }),
});
export type WorkflowExport = z.infer<typeof workflowExportSchema>;
