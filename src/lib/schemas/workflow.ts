import { z } from "zod";
import { NODE_TYPES } from "@/lib/types/workflow";
import { HANDLE_TYPES } from "@/lib/types/handles";

const positionSchema = z.object({ x: z.number(), y: z.number() });
const viewportSchema = z.object({
  x: z.number(),
  y: z.number(),
  zoom: z.number().positive(),
});

// Loose passthrough on node `data` — discriminated narrowing happens at
// the consumer (executor / renderer). Trusting the shape here would force a
// schema rewrite every time we add a setting.
const nodeSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(NODE_TYPES),
    position: positionSchema,
    data: z.record(z.string(), z.unknown()),
    deletable: z.boolean().optional(),
    selected: z.boolean().optional(),
    dragging: z.boolean().optional(),
    measured: z
      .object({ width: z.number().optional(), height: z.number().optional() })
      .optional(),
  })
  .passthrough();

const edgeSchema = z
  .object({
    id: z.string().min(1),
    source: z.string().min(1),
    target: z.string().min(1),
    sourceHandle: z.string().nullable().optional(),
    targetHandle: z.string().nullable().optional(),
    data: z
      .object({ type: z.enum(HANDLE_TYPES) })
      .passthrough()
      .optional(),
    type: z.string().optional(),
    animated: z.boolean().optional(),
  })
  .passthrough();

export const workflowGraphSchema = z.object({
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  viewport: viewportSchema,
});

export const createWorkflowSchema = z.object({
  name: z.string().min(1).max(120).optional(),
});
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;

export const patchWorkflowSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    nodes: z.array(nodeSchema).optional(),
    edges: z.array(edgeSchema).optional(),
    viewport: viewportSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field must be provided",
  });
export type PatchWorkflowInput = z.infer<typeof patchWorkflowSchema>;
