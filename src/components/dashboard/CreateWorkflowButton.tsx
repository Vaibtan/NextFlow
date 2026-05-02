"use client";

import { useTransition } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { createWorkflowAction } from "@/lib/server-actions/workflows";

interface CreateWorkflowButtonProps {
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary";
  label?: string;
}

/**
 * Form-bound button that fires `createWorkflowAction` (server action). The
 * action throws NEXT_REDIRECT to /workflows/<id>, so React resolves the
 * transition by navigating — no client-side router.push needed.
 */
export function CreateWorkflowButton({
  size = "md",
  variant = "primary",
  label = "New workflow",
}: CreateWorkflowButtonProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      size={size}
      variant={variant}
      disabled={isPending}
      onClick={() => startTransition(() => createWorkflowAction())}
    >
      <Plus className="h-4 w-4" />
      {isPending ? "Creating…" : label}
    </Button>
  );
}
