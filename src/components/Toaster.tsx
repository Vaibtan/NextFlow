"use client";

import { useEffect } from "react";
import { Check, CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import { useToastStore, type Toast, type ToastVariant } from "@/lib/store/toast-store";
import { cn } from "@/lib/cn";

const VARIANT_CLASS: Record<ToastVariant, string> = {
  info: "border-neutral-200 bg-white text-neutral-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-red-200 bg-red-50 text-red-900",
};

const VARIANT_ICON: Record<ToastVariant, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: Check,
  warning: TriangleAlert,
  error: CircleAlert,
};

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] flex flex-col items-end gap-2 p-4 sm:p-6">
      <div className="flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} />
        ))}
      </div>
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const Icon = VARIANT_ICON[toast.variant];
  const duration = toast.durationMs ?? 5000;

  useEffect(() => {
    if (duration <= 0) return;
    const t = setTimeout(() => dismiss(toast.id), duration);
    return () => clearTimeout(t);
  }, [toast.id, duration, dismiss]);

  return (
    <div
      role="status"
      className={cn(
        "pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3 py-2.5 shadow-lg",
        VARIANT_CLASS[toast.variant],
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-[11.5px] opacity-80">{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
