"use client";

import { type NodeProps } from "@xyflow/react";
import { NodeShell } from "../NodeShell";
import { NodeHeader } from "../NodeHeader";
import { InputRow } from "../InputRow";
import { OutputRow } from "../OutputRow";
import { OutputPreview } from "../OutputPreview";
import { CROP_IMAGE_HANDLES } from "@/lib/handles";
import { asNodeData, type CropImageManual } from "@/lib/types/workflow";
import { undoControls, useCanvasStore } from "@/lib/store/canvas-store";
import { useRunStore } from "@/lib/store/run-store";

const inputClass =
  "h-7 w-16 rounded border border-neutral-200 bg-white px-1.5 text-right text-xs " +
  "tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-300 disabled:bg-neutral-100";

export function CropImageNode(props: NodeProps) {
  const data = asNodeData(props.data, "crop-image");
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const live = useRunStore((s) => s.liveNodeStates[props.id]);

  const updateManual = (patch: Partial<CropImageManual>) => {
    updateNodeData(props.id, { manual: { ...data.manual, ...patch } });
  };

  const liveOutputUrl = (live?.output as { url?: string } | undefined)?.url;
  const isExecuting =
    live?.isWorkerActive === true || live?.status === "running";
  const runState =
    live?.status === "success"
      ? "success"
      : live?.status === "failed"
        ? "failed"
        : live?.status === "skipped"
          ? "skipped"
          : "idle";

  return (
    <NodeShell
      isSelected={props.selected}
      isExecuting={isExecuting}
      runState={runState}
    >
      <NodeHeader
        nodeId={props.id}
        title="Crop Image"
        description="Crops an image to a percentage-based bounding box. Output URL stored on Vercel Blob."
      />

      <InputRow
        nodeId={props.id}
        handleId={CROP_IMAGE_HANDLES.image}
        label="Input Image"
        handleType="image"
        required
        renderManual={({ disabled }) => (
          <input
            type="text"
            value={data.manual.imageUrl ?? ""}
            placeholder="Paste image URL or connect a source"
            disabled={disabled}
            onFocus={undoControls.pause}
            onBlur={undoControls.resume}
            onChange={(e) => updateManual({ imageUrl: e.target.value })}
            className="block w-full rounded border border-neutral-200 bg-white px-2 py-1 text-[11px] focus:outline-none focus:ring-2 focus:ring-brand-300 disabled:bg-neutral-100"
          />
        )}
      />

      {(
        [
          { id: CROP_IMAGE_HANDLES.x, label: "X Position (%)", key: "x" },
          { id: CROP_IMAGE_HANDLES.y, label: "Y Position (%)", key: "y" },
          { id: CROP_IMAGE_HANDLES.w, label: "Width (%)", key: "w" },
          { id: CROP_IMAGE_HANDLES.h, label: "Height (%)", key: "h" },
        ] as const
      ).map((row) => (
        <InputRow
          key={row.key}
          nodeId={props.id}
          handleId={row.id}
          label={row.label}
          handleType="text"
          renderManual={({ disabled }) => (
            <div className="flex items-center justify-end">
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={data.manual[row.key]}
                disabled={disabled}
                onFocus={undoControls.pause}
                onBlur={undoControls.resume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) updateManual({ [row.key]: v });
                }}
                className={inputClass}
              />
            </div>
          )}
        />
      ))}

      <OutputRow handleId={CROP_IMAGE_HANDLES.out} label="Output Image" handleType="image">
        <OutputPreview imageUrl={liveOutputUrl} placeholder="No output yet" />
      </OutputRow>
    </NodeShell>
  );
}
