"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Mounts a `focus` listener that runs `router.refresh()` whenever the
 * window regains focus. Cheap way to keep the dashboard's `isRunning`
 * pills + last-edited timestamps in sync without polling.
 */
export function WindowFocusRefresh() {
  const router = useRouter();
  useEffect(() => {
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [router]);
  return null;
}
