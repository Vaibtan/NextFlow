"use client";

import { useState } from "react";
import { type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { NodeShell } from "../NodeShell";
import { NodeHeader } from "../NodeHeader";
import { InputRow } from "../InputRow";
import { OutputRow } from "../OutputRow";
import { OutputPreview } from "../OutputPreview";
import { GEMINI_HANDLES } from "@/lib/handles";
import {
  asNodeData,
  type GeminiModelId,
  type GeminiSettings,
} from "@/lib/types/workflow";
import { undoControls, useCanvasStore } from "@/lib/store/canvas-store";
import { useRunStore } from "@/lib/store/run-store";
import { GeminiStreamWatcher } from "../GeminiStreamWatcher";

interface ModelOption {
  id: GeminiModelId;
  label: string;
  available: boolean;
}

const MODEL_OPTIONS: ModelOption[] = [
  { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro", available: true },
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash (coming soon)", available: false },
  { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro (coming soon)", available: false },
  { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash (coming soon)", available: false },
];

const textareaClass =
  "block w-full resize-none rounded border border-neutral-200 bg-white px-2 py-1.5 " +
  "text-[11.5px] leading-snug placeholder:text-neutral-400 " +
  "focus:outline-none focus:ring-2 focus:ring-brand-300 disabled:bg-neutral-100";

export function GeminiNode(props: NodeProps) {
  const data = asNodeData(props.data, "gemini");
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const live = useRunStore((s) => s.liveNodeStates[props.id]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const updateField = <K extends keyof typeof data>(key: K, value: (typeof data)[K]) => {
    updateNodeData(props.id, { [key]: value });
  };

  const updateSettings = (patch: Partial<GeminiSettings>) => {
    updateNodeData(props.id, { settings: { ...data.settings, ...patch } });
  };

  // Live response: streamed tokens during execution, final text after.
  const finalText = (live?.output as { text?: string } | undefined)?.text;
  const responseText = live?.streamedText ?? finalText;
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
      width={320}
      isSelected={props.selected}
      isExecuting={isExecuting}
      runState={runState}
    >
      <GeminiStreamWatcher nodeId={props.id} />
      <NodeHeader
        nodeId={props.id}
        title="Gemini"
        description="Run a Gemini model against the connected inputs. Streams tokens in real time."
        rightSlot={
          <select
            aria-label="Gemini model"
            value={data.model}
            onChange={(e) => updateField("model", e.target.value as GeminiModelId)}
            className="h-6 max-w-[140px] rounded border border-neutral-200 bg-white px-1.5 text-[11px] focus:outline-none focus:ring-1 focus:ring-brand-300"
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} disabled={!opt.available}>
                {opt.label}
              </option>
            ))}
          </select>
        }
      />

      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.prompt}
        label="Prompt"
        handleType="text"
        required
        renderManual={({ disabled }) => (
          <textarea
            rows={3}
            value={data.prompt}
            onFocus={undoControls.pause}
            onBlur={undoControls.resume}
            onChange={(e) => updateField("prompt", e.target.value)}
            disabled={disabled}
            placeholder="Describe what you want Gemini to do…"
            className={textareaClass}
          />
        )}
      />

      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.systemPrompt}
        label="System Prompt"
        handleType="text"
        renderManual={({ disabled }) => (
          <textarea
            rows={2}
            value={data.systemPrompt}
            onFocus={undoControls.pause}
            onBlur={undoControls.resume}
            onChange={(e) => updateField("systemPrompt", e.target.value)}
            disabled={disabled}
            placeholder="Optional system instruction"
            className={textareaClass}
          />
        )}
      />

      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.image}
        label="Image (Vision)"
        handleType="image"
        multi
      />
      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.video}
        label="Video"
        handleType="video"
      />
      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.audio}
        label="Audio"
        handleType="audio"
      />
      <InputRow
        nodeId={props.id}
        handleId={GEMINI_HANDLES.file}
        label="File"
        handleType="file"
      />

      <div className="border-t border-neutral-200/70">
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          className="flex w-full items-center gap-1 px-3 py-1.5 text-left text-[11px] font-medium text-neutral-500 hover:bg-neutral-50"
        >
          {settingsOpen ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
          Settings
        </button>
        {settingsOpen && (
          <div className="space-y-2 border-t border-neutral-200/70 px-3 py-2">
            <SettingNumberRow
              label="Temperature"
              value={data.settings.temperature}
              min={0}
              max={2}
              step={0.05}
              onChange={(v) => updateSettings({ temperature: v })}
            />
            <SettingNumberRow
              label="Top-P"
              value={data.settings.topP}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => updateSettings({ topP: v })}
            />
            <SettingNumberRow
              label="Max Output Tokens"
              value={data.settings.maxOutputTokens}
              min={1}
              max={32_768}
              step={1}
              onChange={(v) => updateSettings({ maxOutputTokens: v })}
            />
          </div>
        )}
      </div>

      <OutputRow handleId={GEMINI_HANDLES.out} label="Response" handleType="text">
        <OutputPreview text={responseText} placeholder="No output yet" />
      </OutputRow>
    </NodeShell>
  );
}

function SettingNumberRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[11px] text-neutral-600">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onFocus={undoControls.pause}
        onBlur={undoControls.resume}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        className="h-6 w-20 rounded border border-neutral-200 bg-white px-1.5 text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-300"
      />
    </label>
  );
}
