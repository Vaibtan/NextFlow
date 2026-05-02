"use client";

import { useTransition } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { createSampleWorkflowAction } from "@/lib/server-actions/seed";

interface TrySampleButtonProps {
  size?: "sm" | "md" | "lg";
}

/**
 * "Try the Sample" CTA. Calls the un-gated `createSampleWorkflowAction`,
 * which seeds a fresh sample row and redirects to its canvas. Reusable
 * after the user deletes the auto-seeded one.
 */
export function TrySampleButton({ size = "md" }: TrySampleButtonProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      variant="secondary"
      size={size}
      disabled={isPending}
      onClick={() => startTransition(() => createSampleWorkflowAction())}
    >
      <Sparkles className="h-4 w-4" />
      {isPending ? "Loading sample…" : "Try the Sample"}
    </Button>
  );
}
