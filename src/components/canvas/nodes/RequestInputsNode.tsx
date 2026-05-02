"use client";

import { useState } from "react";
import { useReactFlow, type NodeProps } from "@xyflow/react";
import { createId } from "@paralleldrive/cuid2";
import { Plus, Trash2, Image as ImageIcon, Type as TypeIcon } from "lucide-react";
import { NodeShell } from "../NodeShell";
import { NodeHeader } from "../NodeHeader";
import { HandleDot } from "../HandleDot";
import { OutputPreview } from "../OutputPreview";
import { fieldHandleId } from "@/lib/handles";
import {
  asNodeData,
  type RequestInputsField,
  type RequestInputsFieldType,
} from "@/lib/types/workflow";
import { cn } from "@/lib/cn";

const textInputClass =
  "block w-full rounded border border-neutral-200 bg-white px-2 py-1 text-[11.5px] " +
  "focus:outline-none focus:ring-2 focus:ring-brand-300";

export function RequestInputsNode(props: NodeProps) {
  const data = asNodeData(props.data, "request-inputs");
  const { updateNodeData, setEdges } = useReactFlow();
  const [adding, setAdding] = useState(false);

  const updateFields = (next: RequestInputsField[]) => {
    updateNodeData(props.id, { fields: next });
  };

  const addField = (fieldType: RequestInputsFieldType) => {
    const baseName = fieldType === "text" ? "text_field" : "image_field";
    // Avoid collision with existing field names by suffixing _N when needed.
    const existingNames = new Set(data.fields.map((f) => f.name));
    let name = baseName;
    let i = 2;
    while (existingNames.has(name)) {
      name = `${baseName}_${i++}`;
    }
    updateFields([
      ...data.fields,
      { id: createId(), name, fieldType, value: "" },
    ]);
    setAdding(false);
  };

  const renameField = (fieldId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    updateFields(
      data.fields.map((f) => (f.id === fieldId ? { ...f, name: trimmed } : f)),
    );
  };

  const setFieldValue = (fieldId: string, value: string) => {
    updateFields(data.fields.map((f) => (f.id === fieldId ? { ...f, value } : f)));
  };

  const deleteField = (fieldId: string) => {
    updateFields(data.fields.filter((f) => f.id !== fieldId));
    // Prune any edges sourced from the deleted field's handle — leaving
    // them around would point at a non-existent `field:<id>` handle.
    const handleId = fieldHandleId(fieldId);
    setEdges((edges) =>
      edges.filter(
        (e) => !(e.source === props.id && e.sourceHandle === handleId),
      ),
    );
  };

  return (
    <NodeShell width={300} isSelected={props.selected}>
      <NodeHeader
        nodeId={props.id}
        title="Request-Inputs"
        showRunPill={false}
        hideMenu // Request-Inputs is non-deletable per TASK.md line 61
        description="Workflow inputs: configurable text + image fields. Each field exposes its own output handle."
        rightSlot={
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            aria-label="Add field"
            className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        }
      />

      {adding && (
        <div className="flex items-center justify-end gap-1 border-b border-neutral-200/70 bg-neutral-50/60 px-3 py-1.5 text-[11px]">
          <span className="text-neutral-500">Add field:</span>
          <button
            type="button"
            onClick={() => addField("text")}
            className="inline-flex items-center gap-1 rounded border border-neutral-200 bg-white px-2 py-0.5 text-[11px] hover:bg-neutral-100"
          >
            <TypeIcon className="h-3 w-3" />
            text
          </button>
          <button
            type="button"
            onClick={() => addField("image")}
            className="inline-flex items-center gap-1 rounded border border-neutral-200 bg-white px-2 py-0.5 text-[11px] hover:bg-neutral-100"
          >
            <ImageIcon className="h-3 w-3" />
            image
          </button>
        </div>
      )}

      {data.fields.length === 0 && (
        <div className="px-3 py-3 text-[11px] italic text-neutral-400">
          No fields yet — click + above to add one.
        </div>
      )}

      {data.fields.map((field) => (
        <RequestField
          key={field.id}
          field={field}
          onRename={renameField}
          onDelete={deleteField}
          onChange={setFieldValue}
        />
      ))}
    </NodeShell>
  );
}

interface FieldRowProps {
  field: RequestInputsField;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onChange: (id: string, value: string) => void;
}

function RequestField({ field, onRename, onDelete, onChange }: FieldRowProps) {
  const [draftName, setDraftName] = useState(field.name);

  return (
    <div className="relative border-t border-neutral-200/60 px-3 py-2">
      {/* RI fields only have OUTPUT handles — they are sources, not targets. */}
      <HandleDot
        flow="source"
        id={fieldHandleId(field.id)}
        handleType={field.fieldType === "image" ? "image" : "text"}
      />

      <div className="flex items-center gap-1">
        <input
          type="text"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onBlur={() => {
            if (draftName !== field.name) onRename(field.id, draftName);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
            } else if (e.key === "Escape") {
              setDraftName(field.name);
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="flex-1 rounded bg-transparent px-1 -mx-1 text-[12px] font-medium text-neutral-800 hover:bg-neutral-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200"
        />
        <span
          className={cn(
            "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium",
            field.fieldType === "image"
              ? "bg-blue-50 text-blue-600"
              : "bg-amber-50 text-amber-600",
          )}
        >
          {field.fieldType === "image" ? (
            <ImageIcon className="h-2.5 w-2.5" />
          ) : (
            <TypeIcon className="h-2.5 w-2.5" />
          )}
          {field.fieldType}
        </span>
        <button
          type="button"
          aria-label="Delete field"
          onClick={() => onDelete(field.id)}
          className="flex h-5 w-5 items-center justify-center rounded text-neutral-400 hover:bg-red-50 hover:text-red-500"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      {field.fieldType === "text" ? (
        <textarea
          rows={2}
          value={field.value}
          onChange={(e) => onChange(field.id, e.target.value)}
          placeholder="Enter text…"
          className={`${textInputClass} mt-1.5 resize-none`}
        />
      ) : (
        <ImageFieldControl
          value={field.value}
          onChange={(v) => onChange(field.id, v)}
        />
      )}
    </div>
  );
}

function ImageFieldControl({
  value,
  onChange: _onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  // Slice 6 swaps this for an Uppy + Transloadit upload flow that writes the
  // CDN URL back via onChange. For now: thumbnail if a URL is set, else a
  // stub upload affordance.
  if (value) {
    return (
      <div className="mt-1.5">
        <OutputPreview imageUrl={value} />
      </div>
    );
  }
  return (
    <button
      type="button"
      disabled
      className="mt-1.5 flex h-12 w-full items-center justify-center rounded border border-dashed border-neutral-300 bg-neutral-50 text-[11px] italic text-neutral-400"
    >
      Upload image (Slice 6)
    </button>
  );
}
