"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

interface NodeTileProps {
  label: string;
  description: string;
  icon: LucideIcon;
  status: "available" | "coming-soon";
  onPick?: () => void;
}

export function NodeTile({ label, description, icon: Icon, status, onPick }: NodeTileProps) {
  const isComingSoon = status === "coming-soon";

  return (
    <button
      type="button"
      disabled={isComingSoon}
      title={isComingSoon ? "Coming soon" : description}
      onClick={onPick}
      className={cn(
        "group relative flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors",
        isComingSoon
          ? "cursor-not-allowed border-neutral-200 bg-neutral-50/60"
          : "border-neutral-200 bg-white hover:border-brand-300 hover:bg-brand-50/40",
      )}
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
          isComingSoon ? "bg-neutral-200/70 text-neutral-400" : "bg-brand-100 text-brand-700",
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "truncate text-[12.5px] font-semibold",
              isComingSoon ? "text-neutral-500" : "text-neutral-900",
            )}
          >
            {label}
          </span>
          {isComingSoon && (
            <span className="shrink-0 rounded-full bg-neutral-200/80 px-1.5 py-px text-[9.5px] font-medium uppercase tracking-wide text-neutral-500">
              Soon
            </span>
          )}
        </div>
        <p
          className={cn(
            "mt-0.5 line-clamp-2 text-[11px] leading-snug",
            isComingSoon ? "text-neutral-400" : "text-neutral-500",
          )}
        >
          {description}
        </p>
      </div>
    </button>
  );
}
