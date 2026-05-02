"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const LINKEDIN_URL = process.env.NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL;

/**
 * Mounted once in the root layout. Emits a single
 * `[NextFlow] Candidate LinkedIn: <url>` log on the initial client render of
 * each pathname (Strict-Mode-safe via a per-pathname ref guard).
 */
export function LinkedInBeacon(): null {
  const pathname = usePathname();
  const lastLoggedFor = useRef<string | null>(null);

  useEffect(() => {
    if (lastLoggedFor.current === pathname) return;
    lastLoggedFor.current = pathname;
    if (!LINKEDIN_URL) return;
    console.log(`[NextFlow] Candidate LinkedIn: ${LINKEDIN_URL}`);
  }, [pathname]);

  return null;
}
