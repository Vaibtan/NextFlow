"use client";

import { useRef, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { OutputPreview } from "./OutputPreview";
import { uploadImageToTransloadit } from "@/lib/uploads";

interface ImageUploadFieldProps {
  value: string;
  onChange: (url: string) => void;
}

const ACCEPT = "image/jpeg,image/jpg,image/png,image/webp,image/gif";

/**
 * Image upload control for Request-Inputs `image_field` rows. Direct-from-
 * browser to Transloadit (design-decisions §6) — bytes never hit our
 * server. On success, writes the CDN URL via `onChange`, which triggers
 * the canvas autosave through the standard updateNodeData flow.
 */
export function ImageUploadField({ value, onChange }: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pickFile = () => inputRef.current?.click();

  const handleFile = async (file: File) => {
    setError(null);
    setProgress(0);
    try {
      const { url } = await uploadImageToTransloadit(file, setProgress);
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="mt-1.5">
      {progress !== null ? (
        <div className="flex h-12 w-full items-center justify-center gap-1.5 rounded border border-dashed border-brand-300 bg-brand-50/40 px-3 text-[11px] font-medium text-brand-700">
          <Loader2 className="h-3 w-3 animate-spin" />
          Uploading… {Math.round(progress * 100)}%
        </div>
      ) : value ? (
        <div className="space-y-1.5">
          <OutputPreview imageUrl={value} />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={pickFile}
              className="text-[10.5px] font-medium text-brand-600 hover:text-brand-700"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => onChange("")}
              className="inline-flex items-center gap-0.5 text-[10.5px] text-neutral-500 hover:text-red-500"
            >
              <X className="h-2.5 w-2.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={pickFile}
          className="flex h-12 w-full items-center justify-center gap-1.5 rounded border border-dashed border-neutral-300 bg-neutral-50 text-[11px] text-neutral-500 hover:border-neutral-400 hover:text-neutral-700"
        >
          <Upload className="h-3 w-3" />
          Upload image
        </button>
      )}
      {error && (
        <p className="mt-1 text-[10.5px] text-red-600" role="alert">
          {error}
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          // Reset so picking the same file twice still fires onChange.
          e.target.value = "";
        }}
      />
    </div>
  );
}
