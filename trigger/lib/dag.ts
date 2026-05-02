import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";
import { db } from "@/lib/db";

/**
 * Server-side DAG helpers used by the orchestrator + epilogue dispatcher.
 * Distinct from `src/lib/dag.ts` (client-side cycle detection) — these
 * helpers reason about a CONCRETE Run + targeted set, not a hypothetical
 * connection.
 */

export interface MinimalEdge {
  source: string;
  target: string;
}

interface ParsedGraph {
  inboundByTarget: Map<string, string[]>;
  outboundBySource: Map<string, string[]>;
}

export function parseGraph(edges: ReadonlyArray<MinimalEdge>): ParsedGraph {
  const inboundByTarget = new Map<string, string[]>();
  const outboundBySource = new Map<string, string[]>();
  for (const e of edges) {
    const ins = inboundByTarget.get(e.target);
    if (ins) ins.push(e.source);
    else inboundByTarget.set(e.target, [e.source]);
    const outs = outboundBySource.get(e.source);
    if (outs) outs.push(e.target);
    else outboundBySource.set(e.source, [e.target]);
  }
  return { inboundByTarget, outboundBySource };
}

/** Direct dependents of `nodeId` — nodes that have at least one edge `nodeId → them`. */
export function findDependents(
  nodeId: string,
  edges: ReadonlyArray<MinimalEdge>,
): string[] {
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.source === nodeId) seen.add(e.target);
  }
  return [...seen];
}

/**
 * Returns the initial-ready set: targeted nodes whose every inbound edge
 * is satisfiable RIGHT NOW — either the upstream is out-of-scope (cached
 * NodeState.lastOutput will be used) or the upstream is in-scope AND has
 * already been resolved (e.g., RI just finished inline).
 *
 * Caller passes `resolvedNodeIds` — typically `{ <RI's id> }` after the
 * orchestrator handles RI inline. Anything not in that set, but inside
 * the targeted set, is still pending.
 */
export function computeInitialReady(args: {
  targetedNodeIds: ReadonlySet<string>;
  resolvedNodeIds: ReadonlySet<string>;
  edges: ReadonlyArray<MinimalEdge>;
}): string[] {
  const { targetedNodeIds, resolvedNodeIds, edges } = args;
  const { inboundByTarget } = parseGraph(edges);
  const ready: string[] = [];
  for (const nodeId of targetedNodeIds) {
    if (resolvedNodeIds.has(nodeId)) continue;
    const upstreams = inboundByTarget.get(nodeId) ?? [];
    const allSatisfied = upstreams.every(
      (u) => !targetedNodeIds.has(u) || resolvedNodeIds.has(u),
    );
    if (allSatisfied) ready.push(nodeId);
  }
  return ready;
}

/**
 * Async check (DB-backed): returns `true` iff every in-scope upstream of
 * `nodeId` has a `NodeExecution` row with `status='success'` for this run.
 * Out-of-scope upstreams are assumed satisfied via `NodeState.lastOutput`.
 */
export async function allInScopeDepsTerminallySucceeded(args: {
  runId: string;
  nodeId: string;
  edges: ReadonlyArray<MinimalEdge>;
  targetedNodeIds: ReadonlySet<string>;
}): Promise<boolean> {
  const { runId, nodeId, edges, targetedNodeIds } = args;
  const upstreams = edges.filter((e) => e.target === nodeId).map((e) => e.source);
  const inScope = upstreams.filter((u) => targetedNodeIds.has(u));
  if (inScope.length === 0) return true;

  const successCount = await db.nodeExecution.count({
    where: { runId, nodeId: { in: inScope }, status: "success" },
  });
  return successCount === new Set(inScope).size;
}

export function nodeById(
  nodes: ReadonlyArray<WorkflowNode>,
  id: string,
): WorkflowNode | undefined {
  return nodes.find((n) => n.id === id);
}

export type { WorkflowNode, WorkflowEdge };
