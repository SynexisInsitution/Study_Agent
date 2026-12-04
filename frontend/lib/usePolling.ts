"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `fn` every `ms` while `enabled`, but only when the tab is visible.
 * When the tab becomes visible again it runs once immediately, so data is fresh.
 * Use this instead of a bare setInterval for any API polling.
 */
export function usePolling(fn: () => unknown, ms: number, enabled = true) {
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; }, [fn]);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => { if (!document.hidden) fnRef.current(); };
    const t = setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ms, enabled]);
}
