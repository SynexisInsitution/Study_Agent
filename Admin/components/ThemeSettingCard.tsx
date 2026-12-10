"use client";

import { useEffect, useState } from "react";
import { Check, Moon, Palette, Sun } from "lucide-react";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

export type AccentKey = "indigo" | "purple" | "blue" | "teal" | "rose" | "mono";

const ACCENTS: { key: AccentKey; label: string; swatch: string }[] = [
  { key: "indigo", label: "Indigo", swatch: "#4f46e5" },
  { key: "purple", label: "Purple", swatch: "#7c3aed" },
  { key: "blue", label: "Blue", swatch: "#2563eb" },
  { key: "teal", label: "Teal", swatch: "#0d9488" },
  { key: "rose", label: "Rose", swatch: "#e11d48" },
  { key: "mono", label: "Monochrome", swatch: "#18181b" },
];

export default function ThemeSettingCard() {
  const [dark, setDark] = useState(true);
  const [accent, setAccent] = useState<AccentKey>("indigo");

  useEffect(() => {
    const sync = () => {
      let savedTheme: string | null = null;
      let savedAccent: string | null = null;
      try {
        savedTheme = localStorage.getItem("theme");
        savedAccent = localStorage.getItem("accent");
      } catch {}
      const attrTheme = document.documentElement.dataset.theme;
      const isDark = attrTheme ? attrTheme === "dark" : savedTheme ? savedTheme === "dark" : false;
      setDark(isDark);

      const attrAccent = document.documentElement.dataset.accent || savedAccent || "indigo";
      const valid = ACCENTS.some((a) => a.key === attrAccent) ? (attrAccent as AccentKey) : "indigo";
      setAccent(valid);
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-accent"],
    });
    return () => observer.disconnect();
  }, []);

  const setTheme = (nextDark: boolean) => {
    setDark(nextDark);
    const val = nextDark ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", val);
    try {
      localStorage.setItem("theme", val);
    } catch {}
  };

  const selectAccent = (key: AccentKey) => {
    setAccent(key);
    document.documentElement.setAttribute("data-accent", key);
    try {
      localStorage.setItem("accent", key);
    } catch {}
    // Clear inline override if set so CSS data-accent tokens take effect immediately
    document.documentElement.style.removeProperty("--color-brand");
    document.documentElement.style.removeProperty("--color-rust");
    document.documentElement.style.removeProperty("--color-rust-dark");
  };

  return (
    <SpotlightCard variant="surface" className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
            {dark ? <Moon size={18} /> : <Sun size={18} />}
          </span>
          <div className="min-w-0">
            <h3 className="font-sans font-semibold text-base text-char">Appearance &amp; Theme</h3>
            <p className="text-xs text-stone mt-0.5">
              Choose Light (white) or Dark (black) mode and customize your accent color.
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Theme mode"
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper p-1"
        >
          <button
            type="button"
            onClick={() => setTheme(false)}
            aria-pressed={!dark}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-label text-xs transition-colors cursor-pointer ${
              !dark
                ? "bg-brand text-white font-medium"
                : "text-stone hover:text-char"
            }`}
          >
            <Sun size={13} />
            Light
          </button>
          <button
            type="button"
            onClick={() => setTheme(true)}
            aria-pressed={dark}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-label text-xs transition-colors cursor-pointer ${
              dark
                ? "bg-brand text-white font-medium"
                : "text-stone hover:text-char"
            }`}
          >
            <Moon size={13} />
            Dark
          </button>
        </div>
      </div>

      <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-stone">
          <Palette size={14} className="text-brand" />
          <span>Accent color</span>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Accent color">
          {ACCENTS.map((item) => {
            const active = accent === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => selectAccent(item.key)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-all cursor-pointer ${
                  active
                    ? "border-char bg-paper font-medium text-char shadow-xs"
                    : "border-line bg-paper-2 text-stone hover:border-char/30 hover:text-char"
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full flex items-center justify-center border border-black/10 shrink-0"
                  style={{ backgroundColor: item.swatch }}
                >
                  {active && <Check size={9} className="text-white" strokeWidth={3} />}
                </span>
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </SpotlightCard>
  );
}
