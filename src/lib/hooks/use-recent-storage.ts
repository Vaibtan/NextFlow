"use client";

import { useEffect } from "react";
import { useUser } from "@clerk/nextjs";
import { useCanvasStore } from "@/lib/store/canvas-store";

const KEY_PREFIX = "nextflow:recent:";

/**
 * Hydrates the picker's "Recent" tab from localStorage on mount, and
 * persists future writes back. Per-user keyed so different reviewers'
 * recents don't bleed across each other on a shared browser.
 */
export function useRecentStorage() {
  const { user } = useUser();
  const userId = user?.id;
  const recent = useCanvasStore((s) => s.recentNodeTypeIds);
  const setRecent = useCanvasStore((s) => s.setRecent);

  // Hydrate
  useEffect(() => {
    if (!userId) return;
    try {
      const raw = window.localStorage.getItem(`${KEY_PREFIX}${userId}`);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((v): v is string => typeof v === "string")) {
        setRecent(parsed);
      }
    } catch {
      // Corrupted entry — ignore and let the next push overwrite.
    }
    // Only run on initial userId resolution.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Persist
  useEffect(() => {
    if (!userId) return;
    try {
      window.localStorage.setItem(`${KEY_PREFIX}${userId}`, JSON.stringify(recent));
    } catch {
      // Storage quota or disabled — not worth surfacing.
    }
  }, [userId, recent]);
}
