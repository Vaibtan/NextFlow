"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/lib/store/toast-store";
import type { ApiErrorBody } from "@/lib/api-error";

interface ImportWorkflowButtonProps {
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary";
}

/**
 * Reads a `.nextflow.json` export, POSTs it to `/api/workflows/import`,
 * and redirects to the new workflow's canvas. Errors surface as toasts.
 */
export function ImportWorkflowButton({
  size = "md",
  variant = "secondary",
}: ImportWorkflowButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleFile = (file: File) => {
    startTransition(async () => {
      try {
        const text = await file.text();
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          throw new Error("File isn't valid JSON");
        }
        const res = await fetch("/api/workflows/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const json = (await res.json()) as { id?: string } | ApiErrorBody;
        if (!res.ok || !("id" in json) || !json.id) {
          throw new Error(
            ("error" in json && (json as ApiErrorBody).error?.message) ||
              `HTTP ${res.status}`,
          );
        }
        toast({ variant: "success", title: "Workflow imported" });
        router.push(`/workflows/${json.id}`);
      } catch (err) {
        toast({
          variant: "error",
          title: "Import failed",
          description: err instanceof Error ? err.message : "Unknown error",
        });
      }
    });
  };

  return (
    <>
      <Button
        size={size}
        variant={variant}
        disabled={isPending}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4" />
        {isPending ? "Importing…" : "Import"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
    </>
  );
}
