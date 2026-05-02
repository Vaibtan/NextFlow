"use client";

import { useCallback, useMemo, useRef } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlowProvider,
  useReactFlow,
  addEdge,
  type NodeTypes,
  type EdgeTypes,
  type Node as RFNode,
  type Edge as RFEdge,
  type Connection,
  type IsValidConnection,
  type OnConnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { WorkflowGraph, WorkflowNode } from "@/lib/types/workflow";
import { RequestInputsNode } from "./nodes/RequestInputsNode";
import { CropImageNode } from "./nodes/CropImageNode";
import { GeminiNode } from "./nodes/GeminiNode";
import { ResponseNode } from "./nodes/ResponseNode";
import { AnimatedEdge } from "./AnimatedEdge";
import { validateConnection } from "@/lib/connection-validator";
import { getSourceHandleType } from "@/lib/handle-registry";
import { createId } from "@paralleldrive/cuid2";

const NODE_TYPES = {
  "request-inputs": RequestInputsNode,
  "crop-image": CropImageNode,
  gemini: GeminiNode,
  response: ResponseNode,
} as const satisfies NodeTypes;

const EDGE_TYPES = {
  animated: AnimatedEdge,
} as const satisfies EdgeTypes;

const DEFAULT_EDGE_OPTIONS = {
  type: "animated",
  animated: true,
};

/**
 * Inner shell — runs INSIDE `<ReactFlowProvider>` so it can call
 * `useReactFlow` to wire validation against the live store state.
 */
function isDefaultViewport(v: WorkflowGraph["viewport"]): boolean {
  return v.x === 0 && v.y === 0 && v.zoom === 1;
}

function CanvasInner({ graph }: { graph: WorkflowGraph }) {
  const { getNodes, getEdges, setEdges } = useReactFlow();
  // One-shot fitView only when the workflow has never been pan/zoomed.
  // Otherwise, the persisted viewport reload would be clobbered.
  const shouldFit = isDefaultViewport(graph.viewport);

  // Latest-state ref so validation closures don't stale.
  const validatorCtxRef = useRef({ getNodes, getEdges });
  validatorCtxRef.current = { getNodes, getEdges };

  const isValidConnection = useCallback<IsValidConnection>((conn) => {
    const nodes = validatorCtxRef.current.getNodes() as unknown as WorkflowNode[];
    const edges = validatorCtxRef.current.getEdges();
    return validateConnection(conn, { nodes, edges });
  }, []);

  const onConnect = useCallback<OnConnect>(
    (conn: Connection) => {
      // Re-validate at the moment of drop (defense in depth — React Flow
      // already called isValidConnection during drag, but the source/target
      // handle could have been deleted during the drag).
      const nodes = validatorCtxRef.current.getNodes() as unknown as WorkflowNode[];
      const edges = validatorCtxRef.current.getEdges();
      if (!validateConnection(conn, { nodes, edges })) return;

      const sourceNode = nodes.find((n) => n.id === conn.source);
      const targetNode = nodes.find((n) => n.id === conn.target);
      if (!sourceNode || !targetNode) return;

      const sourceType = getSourceHandleType(sourceNode, conn.sourceHandle);
      if (!sourceType) return;

      // Edges into the Response node always carry `type: "result"` so they
      // render in the green Response-edge color, regardless of the source
      // handle's type (design-decisions §5a).
      const edgeType = targetNode.type === "response" ? "result" : sourceType;

      const newEdge: RFEdge = {
        id: createId(),
        source: conn.source,
        target: conn.target,
        sourceHandle: conn.sourceHandle ?? null,
        targetHandle: conn.targetHandle ?? null,
        type: "animated",
        animated: true,
        data: { type: edgeType },
      };
      setEdges((curr) => addEdge(newEdge, curr));
    },
    [setEdges],
  );

  return (
    <ReactFlow
      defaultNodes={graph.nodes as unknown as RFNode[]}
      defaultEdges={graph.edges as unknown as RFEdge[]}
      defaultViewport={graph.viewport}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
      isValidConnection={isValidConnection}
      onConnect={onConnect}
      fitView={shouldFit}
      fitViewOptions={{ padding: 0.2 }}
      proOptions={{ hideAttribution: true }}
      deleteKeyCode={["Delete", "Backspace"]}
      multiSelectionKeyCode={["Meta", "Control", "Shift"]}
    >
      <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
      <Controls className="!shadow-md" position="bottom-left" />
      <MiniMap
        position="bottom-right"
        zoomable
        pannable
        className="!rounded-lg !border !border-neutral-200 !bg-white !shadow-md"
      />
    </ReactFlow>
  );
}

export function CanvasShell({ graph }: { graph: WorkflowGraph }) {
  // useMemo so the inner component re-mounts only when the workflow row id
  // changes (graph reference is stable per render).
  const stableGraph = useMemo(() => graph, [graph]);
  return (
    <div className="h-full w-full">
      <ReactFlowProvider>
        <CanvasInner graph={stableGraph} />
      </ReactFlowProvider>
    </div>
  );
}
