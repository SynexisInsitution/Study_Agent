"use client";

import { useEffect } from "react";

type ScrollState = {
  current: number;
  target: number;
  raf: number | null;
  lastTs: number;
};

function isScrollableY(el: Element): boolean {
  const style = window.getComputedStyle(el);
  const oy = style.overflowY;
  if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") return false;
  return el.scrollHeight > el.clientHeight + 1;
}

function canScrollInDir(el: Element, deltaY: number): boolean {
  if (deltaY < 0) return el.scrollTop > 0.5;
  if (deltaY > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 0.5;
  return false;
}

function findScrollTarget(start: EventTarget | null, deltaY: number): Element | null {
  let node = start instanceof Element ? start : null;
  while (node && node !== document.documentElement && node !== document.body) {
    if (node.hasAttribute("data-no-smooth-scroll")) return null;
    if (node.tagName === "SELECT") return null;
    if (isScrollableY(node) && canScrollInDir(node, deltaY)) {
      return node;
    }
    node = node.parentElement;
  }
  const root = document.scrollingElement || document.documentElement;
  if (root.scrollHeight > root.clientHeight + 1 && canScrollInDir(root, deltaY)) {
    return root;
  }
  return null;
}

export default function SmoothScroll() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const states = new WeakMap<Element, ScrollState>();
    const active = new Set<Element>();

    const step = (el: Element, ts: number) => {
      const s = states.get(el);
      if (!s || !el.isConnected) {
        active.delete(el);
        return;
      }

      const dt = s.lastTs ? Math.min(0.05, (ts - s.lastTs) / 1000) : 1 / 60;
      s.lastTs = ts;

      // Frame-rate independent exponential smoothing (silky on 60Hz, 120Hz, 144Hz)
      const factor = 1 - Math.exp(-14 * dt);
      const diff = s.target - s.current;

      if (Math.abs(diff) < 0.5) {
        el.scrollTo({ top: s.target, behavior: "instant" as ScrollBehavior });
        s.current = s.target;
        s.raf = null;
        s.lastTs = 0;
        active.delete(el);
        return;
      }

      s.current += diff * factor;
      el.scrollTo({ top: s.current, behavior: "instant" as ScrollBehavior });
      s.raf = window.requestAnimationFrame((nextTs) => step(el, nextTs));
    };

    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 36;
      else if (e.deltaMode === 2) dy *= window.innerHeight;
      if (!dy) return;

      // Let high-frequency precision trackpads (very small sub-pixel / single-px bursts) feel native
      const target = findScrollTarget(e.target, dy);
      if (!target) return;

      e.preventDefault();

      const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight);
      let s = states.get(target);
      if (!s) {
        s = { current: target.scrollTop, target: target.scrollTop, raf: null, lastTs: 0 };
        states.set(target, s);
      } else if (!s.raf) {
        s.current = target.scrollTop;
        s.target = target.scrollTop;
      }

      s.target = Math.max(0, Math.min(maxScroll, s.target + dy));

      if (!s.raf) {
        active.add(target);
        s.lastTs = 0;
        s.raf = window.requestAnimationFrame((ts) => step(target, ts));
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", onWheel);
      active.forEach((el) => {
        const s = states.get(el);
        if (s?.raf) window.cancelAnimationFrame(s.raf);
      });
      active.clear();
    };
  }, []);

  return null;
}
