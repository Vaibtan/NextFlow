import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";
import { TARGET_HANDLE_REGISTRY } from "@/lib/handle-registry";
import { asNodeData } from "@/lib/types/workflow";

export interface MissingUpstream {
  nodeId: string;
  nodeName: string;
  handleId: string;
}

export interface PreflightResult {
  ok: boolean;
  missing: MissingUpstream[];
}

interface NodeStateRow {
  nodeId: string;
  lastRunStatus: string | null;
}

/**
 * Validates — synchronously, BEFORE creating a Run row — that every
 * targeted node's required inputs are reachable. Per design-decisions §1
 * & §2, an input is "reachable" iff it's:
 *   - manually entered, OR
 *   - connected from another in-scope (targeted) node, OR
 *   - connected from an out-of-scope upstream whose `NodeState.lastOutput`
 *     was last written with `lastRunStatus = 'success'` (cached).
 *
 * Returns the missing-input list rather than throwing — the API route
 * maps it to a 422 `MISSING_UPSTREAM_OUTPUT` envelope.
 */
export function preflightRunInputs(args: {
  nodes: ReadonlyArray<WorkflowNode>;
  edges: ReadonlyArray<WorkflowEdge>;
  targetedNodeIds: ReadonlySet<string>;
  cachedSuccessfulNodeIds: ReadonlySet<string>;
}): PreflightResult {
  const { nodes, edges, targetedNodeIds, cachedSuccessfulNodeIds } = args;
  const missing: MissingUpstream[] = [];

  const nodeById = new Map<string, WorkflowNode>();
  for (const n of nodes) nodeById.set(n.id, n);

  for (const nodeId of targetedNodeIds) {
    const node = nodeById.get(nodeId);
    if (!node || !node.type) continue;
    if (node.type === "request-inputs") continue; // RI has no inputs

    const targetSpecs = TARGET_HANDLE_REGISTRY[node.type];
    for (const handleId of Object.keys(targetSpecs)) {
      const spec = targetSpecs[handleId];
      if (!spec || !spec.required) continue;

      const incoming = edges.filter(
        (e) => e.target === nodeId && e.targetHandle === handleId,
      );

      if (incoming.length > 0) {
        // At least one upstream — verify ALL incoming sources are reachable
        // (in-scope OR cached success).
        const reachable = incoming.every(
          (e) =>
            targetedNodeIds.has(e.source) ||
            cachedSuccessfulNodeIds.has(e.source),
        );
        if (!reachable) {
          missing.push({
            nodeId,
            nodeName: node.type,
            handleId,
          });
        }
      } else {
        // No connection — fall back to manual.
        const manual = readManualValue(node, handleId);
        const isPresent =
          manual !== undefined &&
          manual !== null &&
          (typeof manual !== "string" || manual.trim().length > 0);
        if (!isPresent) {
          missing.push({ nodeId, nodeName: node.type, handleId });
        }
      }
    }
  }

  return { ok: missing.length === 0, missing };
}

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
  }
  return undefined;
}

export function buildCachedSuccessSet(states: NodeStateRow[]): Set<string> {
  const out = new Set<string>();
  for (const s of states) {
    if (s.lastRunStatus === "success") out.add(s.nodeId);
  }
  return out;
}

export function buildTargetedNodeIds(args: {
  nodes: ReadonlyArray<WorkflowNode>;
  scope: { type: "full" | "partial" | "single"; nodeIds?: string[] };
}): Set<string> {
  if (args.scope.type === "full") {
    return new Set(args.nodes.map((n) => n.id));
  }
  return new Set(args.scope.nodeIds ?? []);
}
