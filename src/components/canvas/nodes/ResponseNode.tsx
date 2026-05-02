"use client";

import { type NodeProps } from "@xyflow/react";
import { NodeShell } from "../NodeShell";
import { NodeHeader } from "../NodeHeader";
import { InputRow } from "../InputRow";
import { OutputPreview } from "../OutputPreview";
import { RESPONSE_HANDLES } from "@/lib/handles";
import { asNodeData } from "@/lib/types/workflow";
import { useRunStore } from "@/lib/store/run-store";

/**
 * Response node — single `result` target handle that accepts any source
 * type. No source handle, no manual control. Final-result preview lives
 * in the body.
 */
export function ResponseNode(props: NodeProps) {
  const data = asNodeData(props.data, "response");
  const live = useRunStore((s) => s.liveNodeStates[props.id]);
  const value = (live?.output as { value?: unknown } | undefined)?.value;
  const previewText =
    typeof value === "string"
      ? value
      : value !== undefined
        ? JSON.stringify(value, null, 2)
        : undefined;
  const isExecuting =
    live?.isWorkerActive === true || live?.status === "running";
  const runState =
    live?.status === "success"
      ? "success"
      : live?.status === "failed"
        ? "failed"
        : "idle";

  return (
    <NodeShell
      isSelected={props.selected}
      isExecuting={isExecuting}
      runState={runState}
    >
      <NodeHeader
        nodeId={props.id}
        title="Response"
        showRunPill={false}
        hideMenu // Response is non-deletable per TASK.md line 61
        description="Captures the workflow's final output."
      />

      <InputRow
        nodeId={props.id}
        handleId={RESPONSE_HANDLES.result}
        label={data.label ? `${data.label} (result)` : "result"}
        handleType="result"
        required
      />

      <div className="px-3 pb-3">
        <OutputPreview
          text={previewText}
          placeholder="No output yet — run the workflow to capture the final result."
        />
      </div>
    </NodeShell>
  );
}
