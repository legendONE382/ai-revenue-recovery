"use client";

import { useEffect } from "react";

/**
 * Keeps background work moving while the app is open. `/api/status` runs a small, lease-guarded
 * worker slice when jobs are queued or the scheduler has gone quiet, so a missing or throttled
 * external cron does not stall sync and notifications.
 */
export function BackgroundSync() {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      let pending = 0;
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { pendingJobs?: number };
          pending = data.pendingJobs ?? 0;
        }
      } catch {
        /* offline or signed out — try again later */
      }
      if (cancelled) return;
      timer = setTimeout(tick, pending > 0 ? 6_000 : 60_000);
    };

    timer = setTimeout(tick, 3_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return null;
}
