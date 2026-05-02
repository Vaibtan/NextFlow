import { db } from "@/lib/db";
import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";
import { TARGET_HANDLE_REGISTRY } from "@/lib/handle-registry";
import { REQUEST_INPUTS_FIELD_HANDLE_PREFIX } from "@/lib/handles";
import type { ResolvedInput, ResolvedInputs } from "./types";
import { asNodeData } from "@/lib/types/workflow";

/**
 * Resolves every target handle on `nodeId` to its source value (live,
 * cached, or manual) — invoked by the dispatcher (orchestrator OR a peer
 * worker's epilogue) before triggering the worker. The resolved payload
 * is embedded in the worker's `inputs` so the worker doesn't re-read
 * upstream state.
 *
 * Per design-decisions §1+§2:
 *   - Out-of-scope upstreams must come from `NodeState.lastOutput` (cached)
 *   - In-scope upstreams must already have `NodeExecution.status='success'`
 *     for this run (live)
 *   - Otherwise the input falls back to the node's stored manual value
 *
 * Required-but-missing inputs throw — the API-route preflight already
 * covered the user-facing 422 path, so anything reaching this function
 * is a programming error or out-of-band edit.
 */
export async function resolveInputsForNode(args: {
  workflowId: string;
  runId: string;
  node: WorkflowNode;
  edges: ReadonlyArray<WorkflowEdge>;
  targetedNodeIds: ReadonlySet<string>;
  /** Snapshot of the workflow nodes used to extract per-handle output values. */
  nodes: ReadonlyArray<WorkflowNode>;
}): Promise<ResolvedInputs> {
  const { workflowId, runId, node, edges, targetedNodeIds, nodes } = args;
  const nodeType = node.type;
  if (!nodeType) throw new Error(`Node ${node.id} has no type`);

  const targetSpecs = TARGET_HANDLE_REGISTRY[nodeType];

  // Group inbound edges by target-handle id.
  const incomingByHandle = new Map<string, WorkflowEdge[]>();
  for (const edge of edges) {
    if (edge.target !== node.id || !edge.targetHandle) continue;
    const list = incomingByHandle.get(edge.targetHandle);
    if (list) list.push(edge);
    else incomingByHandle.set(edge.targetHandle, [edge]);
  }

  const resolved: ResolvedInputs = {};

  for (const handleId of Object.keys(targetSpecs)) {
    const spec = targetSpecs[handleId];
    if (!spec) continue;
    const incoming = incomingByHandle.get(handleId);

    if (incoming && incoming.length > 0) {
      const values: ResolvedInput[] = [];
      for (const edge of incoming) {
        const upstream = nodes.find((n) => n.id === edge.source);
        if (!upstream) {
          throw new Error(
            `Upstream node ${edge.source} not found for ${node.id}.${handleId}`,
          );
        }
        if (targetedNodeIds.has(upstream.id)) {
          const exec = await db.nodeExecution.findUnique({
            where: { runId_nodeId: { runId, nodeId: upstream.id } },
            select: { output: true, status: true },
          });
          if (!exec || exec.status !== "success") {
            throw new Error(
              `In-scope upstream ${upstream.id} not yet successful for ${node.id}.${handleId}`,
            );
          }
          values.push({
            source: "live",
            value: extractValueFromOutput(exec.output, upstream, edge.sourceHandle),
            fromNodeId: upstream.id,
            fromHandleId: edge.sourceHandle ?? undefined,
          });
        } else {
          const cache = await db.nodeState.findUnique({
            where: { workflowId_nodeId: { workflowId, nodeId: upstream.id } },
            select: { lastOutput: true, lastRunStatus: true },
          });
          if (!cache || cache.lastRunStatus !== "success") {
            throw new Error(
              `Cached output missing for out-of-scope upstream ${upstream.id} (handle ${node.id}.${handleId})`,
            );
          }
          values.push({
            source: "cached",
            value: extractValueFromOutput(
              cache.lastOutput,
              upstream,
              edge.sourceHandle,
            ),
            fromNodeId: upstream.id,
            fromHandleId: edge.sourceHandle ?? undefined,
          });
        }
      }
      resolved[handleId] = spec.multi ? values : (values[0] as ResolvedInput);
    } else {
      const manualValue = readManualValue(node, handleId);
      if (manualValue !== undefined && manualValue !== "") {
        resolved[handleId] = { source: "manual", value: manualValue };
      } else if (spec.required) {
        throw new Error(
          `Required input ${node.id}.${handleId} has neither connection nor manual value`,
        );
      }
    }
  }

  return resolved;
}

/**
 * Pulls the typed scalar from an upstream's full output record. Each node
 * type emits a structured output; this helper knows how to read the right
 * field given a source-handle id.
 */
export function extractValueFromOutput(
  output: unknown,
  sourceNode: WorkflowNode,
  sourceHandleId: string | null | undefined,
): unknown {
  if (output === null || output === undefined) return undefined;

  if (sourceNode.type === "request-inputs") {
    if (!sourceHandleId?.startsWith(REQUEST_INPUTS_FIELD_HANDLE_PREFIX)) return undefined;
    const fieldId = sourceHandleId.slice(REQUEST_INPUTS_FIELD_HANDLE_PREFIX.length);
    const fields = (output as { fields?: Record<string, unknown> }).fields;
    return fields?.[fieldId];
  }
  if (sourceNode.type === "crop-image") {
    return (output as { url?: string }).url;
  }
  if (sourceNode.type === "gemini") {
    return (output as { text?: string }).text;
  }
  // Fallback: return the whole output (dispatcher of an unknown type).
  return output;
}

/** Looks up the node's stored manual value for a given target handle. */
function readManualValue(node: WorkflowNode, handleId: string): unknown {
  if (node.type === "crop-image") {
    const data = asNodeData(node.data, "crop-image");
    if (handleId === "image-in") return data.manual.imageUrl;
    if (handleId === "x-in") return data.manual.x;
    if (handleId === "y-in") return data.manual.y;
    if (handleId === "w-in") return data.manual.w;
    if (handleId === "h-in") return data.manual.h;
  }
  if (node.type === "gemini") {
    const data = asNodeData(node.data, "gemini");
    if (handleId === "prompt-in") return data.prompt;
    if (handleId === "system-prompt-in") return data.systemPrompt;
    // image/video/audio/file have no manual fallback (connection-only).
  }
  return undefined;
}
