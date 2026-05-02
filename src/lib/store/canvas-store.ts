"use client";

import { create } from "zustand";
import { temporal } from "zundo";
import {
  applyEdgeChanges,
  applyNodeChanges,
  type EdgeChange,
  type NodeChange,
  type Viewport,
} from "@xyflow/react";
import type {
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeData,
} from "@/lib/types/workflow";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface CanvasState {
  workflowId: string | null;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport: Viewport;
  // Lifecycle
  saveStatus: SaveStatus;
  saveError: string | null;
  /** When true, the canvas blocks editing — Slice 8 sets this during runs. */
  isLocked: boolean;
  // Picker
  pickerOpen: boolean;
  pickerAnchor: { x: number; y: number } | null;
  /** Per-user picker LRU, persisted to localStorage by `useRecentStorage`. */
  recentNodeTypeIds: string[];
  /** Currently-selected node ids (multi-select for "Run Selected"). */
  selectedNodeIds: string[];
}

interface CanvasActions {
  /** Hydrate the store from a fetched workflow. Resets save/lock state. */
  loadWorkflow: (id: string, graph: WorkflowGraph) => void;
  // RF event handlers (controlled mode)
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  setViewport: (vp: Viewport) => void;
  // Mutators
  addNode: (node: WorkflowNode) => void;
  deleteNode: (id: string) => void;
  updateNodeData: (id: string, partial: Record<string, unknown>) => void;
  setNodes: (next: WorkflowNode[] | ((prev: WorkflowNode[]) => WorkflowNode[])) => void;
  setEdges: (next: WorkflowEdge[] | ((prev: WorkflowEdge[]) => WorkflowEdge[])) => void;
  appendEdge: (edge: WorkflowEdge) => void;
  /** Removes any edges sourced from `(nodeId, handleId)` — used when an
   *  RI field is deleted, since the field's source handle goes away. */
  removeEdgesForFieldHandle: (nodeId: string, handleId: string) => void;
  // Lifecycle
  setSaveStatus: (s: SaveStatus, err?: string | null) => void;
  setLocked: (v: boolean) => void;
  // Picker
  openPicker: (anchor: { x: number; y: number }) => void;
  closePicker: () => void;
  pushRecent: (nodeTypeId: string) => void;
  setRecent: (ids: string[]) => void;
  // Selection
  setSelectedNodeIds: (ids: string[]) => void;
}

const INITIAL_STATE: CanvasState = {
  workflowId: null,
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  saveStatus: "idle",
  saveError: null,
  isLocked: false,
  pickerOpen: false,
  pickerAnchor: null,
  recentNodeTypeIds: [],
  selectedNodeIds: [],
};

const RECENT_LIMIT = 6;

export const useCanvasStore = create<CanvasState & CanvasActions>()(
  temporal(
    (set, get) => ({
      ...INITIAL_STATE,

      loadWorkflow: (workflowId, graph) =>
        set({
          workflowId,
          nodes: graph.nodes,
          edges: graph.edges,
          viewport: graph.viewport,
          saveStatus: "idle",
          saveError: null,
          isLocked: false,
        }),

      onNodesChange: (changes) => {
        // Drag-coalesced history: pause zundo while a drag is in progress
        // so the past stack records ONE entry per drag (the pre-drag
        // snapshot, captured when the position change first arrived).
        const positionChange = changes.find(
          (c): c is Extract<NodeChange, { type: "position" }> => c.type === "position",
        );
        if (positionChange) {
          const temp = useCanvasStore.temporal.getState();
          if (positionChange.dragging === true) temp.pause();
          else if (positionChange.dragging === false) temp.resume();
        }
        set({ nodes: applyNodeChanges(changes, get().nodes) as WorkflowNode[] });
      },

      onEdgesChange: (changes) =>
        set({ edges: applyEdgeChanges(changes, get().edges) as WorkflowEdge[] }),

      setViewport: (viewport) => set({ viewport }),

      addNode: (node) => set({ nodes: [...get().nodes, node] }),

      deleteNode: (id) => {
        const node = get().nodes.find((n) => n.id === id);
        if (!node || node.deletable === false) return;
        set({
          nodes: get().nodes.filter((n) => n.id !== id),
          // Atomic edge cleanup — never leave dangling edges.
          edges: get().edges.filter((e) => e.source !== id && e.target !== id),
        });
      },

      updateNodeData: (id, partial) =>
        set({
          nodes: get().nodes.map((n) =>
            n.id === id
              ? { ...n, data: { ...n.data, ...partial } as WorkflowNodeData }
              : n,
          ),
        }),

      setNodes: (next) =>
        set({ nodes: typeof next === "function" ? next(get().nodes) : next }),

      setEdges: (next) =>
        set({ edges: typeof next === "function" ? next(get().edges) : next }),

      appendEdge: (edge) => set({ edges: [...get().edges, edge] }),

      removeEdgesForFieldHandle: (nodeId, handleId) =>
        set({
          edges: get().edges.filter(
            (e) => !(e.source === nodeId && e.sourceHandle === handleId),
          ),
        }),

      setSaveStatus: (saveStatus, err = null) =>
        set({ saveStatus, saveError: err }),

      setLocked: (isLocked) => set({ isLocked }),

      openPicker: (pickerAnchor) =>
        set({ pickerOpen: true, pickerAnchor }),

      closePicker: () => set({ pickerOpen: false, pickerAnchor: null }),

      pushRecent: (id) => {
        const filtered = get().recentNodeTypeIds.filter((x) => x !== id);
        set({ recentNodeTypeIds: [id, ...filtered].slice(0, RECENT_LIMIT) });
      },

      setRecent: (recentNodeTypeIds) =>
        set({ recentNodeTypeIds: recentNodeTypeIds.slice(0, RECENT_LIMIT) }),

      setSelectedNodeIds: (ids) => set({ selectedNodeIds: ids }),
    }),
    {
      // Only the canvas graph belongs in undo history. UI state, save status,
      // and the picker LRU are NOT undoable.
      partialize: (s) => ({ nodes: s.nodes, edges: s.edges }),
      limit: 100,
    },
  ),
);

/**
 * Imperative undo/redo controls. Keyboard handlers and the typing
 * pause/resume guards live outside React, so a static surface is more
 * convenient than going through hooks.
 */
export const undoControls = {
  undo: () => useCanvasStore.temporal.getState().undo(),
  redo: () => useCanvasStore.temporal.getState().redo(),
  pause: () => useCanvasStore.temporal.getState().pause(),
  resume: () => useCanvasStore.temporal.getState().resume(),
  clear: () => useCanvasStore.temporal.getState().clear(),
};
