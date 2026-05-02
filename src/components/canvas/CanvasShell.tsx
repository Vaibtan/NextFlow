"use client";

import { useCallback, useEffect } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlowProvider,
  type Connection,
  type IsValidConnection,
  type NodeTypes,
  type EdgeTypes,
  type OnConnect,
  type Node as RFNode,
  type Edge as RFEdge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { WorkflowEdge, WorkflowGraph } from "@/lib/types/workflow";
import { RequestInputsNode } from "./nodes/RequestInputsNode";
import { CropImageNode } from "./nodes/CropImageNode";
import { GeminiNode } from "./nodes/GeminiNode";
import { ResponseNode } from "./nodes/ResponseNode";
import { AnimatedEdge } from "./AnimatedEdge";
import { BottomBar } from "./BottomBar";
import { Picker } from "./picker/Picker";
import { RunSubscriber } from "./RunSubscriber";
import { validateConnection } from "@/lib/connection-validator";
import { getSourceHandleType } from "@/lib/handle-registry";
import { undoControls, useCanvasStore } from "@/lib/store/canvas-store";
import { useRunStore } from "@/lib/store/run-store";
import { useCanvasAutosave } from "@/lib/hooks/use-canvas-autosave";
import { useCanvasKeyboard } from "@/lib/hooks/use-canvas-keyboard";
import { useRecentStorage } from "@/lib/hooks/use-recent-storage";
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

function isDefaultViewport(v: WorkflowGraph["viewport"]): boolean {
  return v.x === 0 && v.y === 0 && v.zoom === 1;
}

interface CanvasShellProps {
  workflowId: string;
  initialGraph: WorkflowGraph;
}

function CanvasInner({ workflowId, initialGraph }: CanvasShellProps) {
  // Controlled-mode bindings — the Zustand store is the canvas source of
  // truth. React Flow renders from it and dispatches changes back via
  // onNodesChange / onEdgesChange.
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const onNodesChange = useCanvasStore((s) => s.onNodesChange);
  const onEdgesChange = useCanvasStore((s) => s.onEdgesChange);
  const setViewport = useCanvasStore((s) => s.setViewport);
  const appendEdge = useCanvasStore((s) => s.appendEdge);
  const isLocked = useCanvasStore((s) => s.isLocked);

  const currentRunId = useRunStore((s) => s.currentRunId);
  const accessToken = useRunStore((s) => s.accessToken);

  // Hydrate the store from the RSC-fetched workflow on mount AND clear
  // any leftover undo history so the load isn't undoable.
  const loadWorkflow = useCanvasStore((s) => s.loadWorkflow);
  useEffect(() => {
    loadWorkflow(workflowId, initialGraph);
    undoControls.clear();
  }, [workflowId, initialGraph, loadWorkflow]);

  // Cross-cutting concerns
  useCanvasAutosave(workflowId);
  useCanvasKeyboard();
  useRecentStorage();

  const isValidConnection = useCallback<IsValidConnection>((conn) => {
    const { nodes: currentNodes, edges: currentEdges } = useCanvasStore.getState();
    return validateConnection(conn, { nodes: currentNodes, edges: currentEdges });
  }, []);

  const onConnect = useCallback<OnConnect>(
    (conn: Connection) => {
      const { nodes: currentNodes, edges: currentEdges } = useCanvasStore.getState();
      if (!validateConnection(conn, { nodes: currentNodes, edges: currentEdges })) return;

      const sourceNode = currentNodes.find((n) => n.id === conn.source);
      const targetNode = currentNodes.find((n) => n.id === conn.target);
      if (!sourceNode || !targetNode) return;

      const sourceType = getSourceHandleType(sourceNode, conn.sourceHandle);
      if (!sourceType) return;

      // Edges into Response always carry `type: "result"` so they render
      // green (design-decisions §5a), regardless of the source's type.
      const edgeType = targetNode.type === "response" ? "result" : sourceType;

      const newEdge: WorkflowEdge = {
        id: createId(),
        source: conn.source,
        target: conn.target,
        sourceHandle: conn.sourceHandle ?? null,
        targetHandle: conn.targetHandle ?? null,
        type: "animated",
        animated: true,
        data: { type: edgeType },
      };
      appendEdge(newEdge);
    },
    [appendEdge],
  );

  const shouldFit = isDefaultViewport(initialGraph.viewport);

  return (
    <ReactFlow
      nodes={nodes as unknown as RFNode[]}
      edges={edges as unknown as RFEdge[]}
      defaultViewport={initialGraph.viewport}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onViewportChange={setViewport}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
      isValidConnection={isValidConnection}
      onConnect={onConnect}
      fitView={shouldFit}
      fitViewOptions={{ padding: 0.2 }}
      proOptions={{ hideAttribution: true }}
      deleteKeyCode={isLocked ? null : ["Delete", "Backspace"]}
      multiSelectionKeyCode={["Meta", "Control", "Shift"]}
      nodesDraggable={!isLocked}
      nodesConnectable={!isLocked}
      elementsSelectable={!isLocked}
    >
      <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
      <Controls className="!shadow-md" position="bottom-left" />
      <MiniMap
        position="bottom-right"
        zoomable
        pannable
        className="!rounded-lg !border !border-neutral-200 !bg-white !shadow-md"
      />
      <BottomBar />
      <Picker />
      {currentRunId && accessToken && (
        <RunSubscriber runId={currentRunId} accessToken={accessToken} />
      )}
    </ReactFlow>
  );
}

export function CanvasShell({ workflowId, initialGraph }: CanvasShellProps) {
  return (
    <div className="h-full w-full">
      <ReactFlowProvider>
        <CanvasInner workflowId={workflowId} initialGraph={initialGraph} />
      </ReactFlowProvider>
    </div>
  );
}
