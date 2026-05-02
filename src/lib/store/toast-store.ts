"use client";

import { create } from "zustand";

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface Toast {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  /** Auto-dismiss after (ms). Set 0 to disable. Default: 5000. */
  durationMs?: number;
}

interface ToastState {
  toasts: Toast[];
}

interface ToastActions {
  push: (toast: Omit<Toast, "id">) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const newToastId = () =>
  `toast_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const useToastStore = create<ToastState & ToastActions>()((set) => ({
  toasts: [],
  push: (toast) => {
    const id = newToastId();
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    return id;
  },
  dismiss: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

export function toast(args: Omit<Toast, "id">): string {
  return useToastStore.getState().push(args);
}
