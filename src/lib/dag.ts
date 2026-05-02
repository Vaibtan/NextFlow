import type { WorkflowEdge, WorkflowNode } from "@/lib/types/workflow";

interface MinimalEdge {
  source: string;
  target: string;
}

/**
 * Returns `true` iff adding an edge `source → target` would introduce a
 * cycle in the existing edge set. BFS from `target` along outbound edges;
 * if we reach `source`, we'd close a loop.
 */
export function wouldCreateCycle(
  source: string,
  target: string,
  edges: ReadonlyArray<MinimalEdge>,
): boolean {
  if (source === target) return true;

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.source);
    if (list) list.push(e.target);
    else adj.set(e.source, [e.target]);
  }

  const visited = new Set<string>([target]);
  const queue: string[] = [target];

  while (queue.length > 0) {
    const node = queue.shift();
    if (node === undefined) break;
    const out = adj.get(node);
    if (!out) continue;
    for (const next of out) {
      if (next === source) return true;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/**
 * Returns the immediate dependents of `nodeId` — every node that has at
 * least one edge whose `source === nodeId`.
 */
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
 * Returns the set of node ids that are upstream of `nodeId` (transitive
 * closure via inbound edges).
 */
export function transitiveUpstream(
  nodeId: string,
  edges: ReadonlyArray<MinimalEdge>,
): Set<string> {
  const reverseAdj = new Map<string, string[]>();
  for (const e of edges) {
    const list = reverseAdj.get(e.target);
    if (list) list.push(e.source);
    else reverseAdj.set(e.target, [e.source]);
  }

  const upstream = new Set<string>();
  const queue: string[] = [nodeId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === undefined) break;
    for (const parent of reverseAdj.get(cur) ?? []) {
      if (!upstream.has(parent)) {
        upstream.add(parent);
        queue.push(parent);
      }
    }
  }
  return upstream;
}

/** Convenience wrapper that takes typed workflow nodes/edges. */
export function workflowWouldCreateCycle(
  source: string,
  target: string,
  edges: ReadonlyArray<WorkflowEdge>,
): boolean {
  return wouldCreateCycle(source, target, edges);
}

export type { WorkflowEdge, WorkflowNode };
