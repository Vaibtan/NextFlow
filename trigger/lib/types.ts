import type { WorkflowEdge, WorkflowNode, WorkflowNodeData } from "@/lib/types/workflow";

/**
 * Provenance + value for a single resolved input. Written verbatim into
 * `NodeExecution.inputs` for history (design-decisions §2).
 */
export interface ResolvedInput {
  source: "manual" | "cached" | "live";
  value: unknown;
  fromNodeId?: string;
  fromHandleId?: string;
}

/**
 * Per-target-handle resolved inputs. Multi handles (e.g., Gemini Image Vision)
 * carry an array; single handles carry a scalar.
 */
export type ResolvedInputs = Record<string, ResolvedInput | ResolvedInput[]>;

export interface RunScope {
  type: "full" | "partial" | "single";
  nodeIds?: string[];
}

/**
 * Payload handed to every worker task. The dispatcher (orchestrator or a
 * peer worker's epilogue) pre-resolves inputs and embeds them here so
 * workers don't re-read the DB at start.
 */
export interface WorkerPayload {
  runId: string;
  workflowId: string;
  nodeId: string;
  /** Snapshot of the node's data at scheduling time. Persisted to NodeExecution.nodeSnapshot. */
  nodeSnapshot: WorkflowNodeData;
  inputs: ResolvedInputs;
}

export interface OrchestratorPayload {
  runId: string;
  workflowId: string;
  scope: RunScope;
  /** The targeted node-id set, computed by `POST /api/runs`. */
  targetedNodeIds: string[];
}

/**
 * Shape persisted as `Workflow.nodes` / `Workflow.edges` and parsed when a
 * task loads the workflow graph mid-run.
 */
export interface WorkflowGraphPayload {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}
