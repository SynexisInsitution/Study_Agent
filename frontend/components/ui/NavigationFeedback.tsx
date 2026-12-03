"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";

/**
 * Global navigation & tap-trigger indicator:
 * When a user taps any internal link/card (especially on mobile), immediately
 * shows a top progress bar and a subtle loading pill until the new route renders.
 */
export default function NavigationFeedback() {
  const pathname = usePathname();
  const [navigating, setNavigating] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear loading state whenever the route changes
  useEffect(() => {
    setNavigating(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:") || anchor.target === "_blank") return;

      const targetPath = href.split("?")[0].split("#")[0];
      if (targetPath === pathname) return;

      setNavigating(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setNavigating(false), 6000);
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pathname]);

  if (!navigating) return null;

  return (
    <>
      <div className="fixed top-0 left-0 right-0 z-[100] h-[3px] bg-rust/15 overflow-hidden pointer-events-none">
        <div className="h-full w-1/2 bg-rust animate-nav-bar" />
      </div>
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-5 right-5 z-[100] rounded-full bg-char text-paper px-3.5 py-2 text-xs font-label shadow-lg inline-flex items-center gap-2 pointer-events-none"
      >
        <Loader2 size={14} className="animate-spin text-rust" />
        Loading…
      </div>
    </>
  );
}
