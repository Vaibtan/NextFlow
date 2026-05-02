"use client";

import { Download } from "lucide-react";
import { toast } from "@/lib/store/toast-store";

/**
 * Triggers a JSON download of the current workflow. The browser handles
 * the file save via Content-Disposition on the export endpoint.
 */
export function ExportWorkflowButton({ workflowId }: { workflowId: string }) {
  const onExport = async () => {
    try {
      const res = await fetch(`/api/workflows/${workflowId}/export`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      // Use the server-set Content-Disposition filename if available;
      // otherwise fall back to a sensible default.
      const cd = res.headers.get("content-disposition") ?? "";
      const match = /filename="?([^"]+)"?/.exec(cd);
      const filename = match?.[1] ?? `workflow-${workflowId}.json`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({
        variant: "error",
        title: "Export failed",
        description: err instanceof Error ? err.message : "Unknown error",
      });
    }
  };

  return (
    <button
      type="button"
      onClick={onExport}
      aria-label="Export workflow as JSON"
      title="Export workflow as JSON"
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
    >
      <Download className="h-4 w-4" />
    </button>
  );
}
