"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

// Black / white theme switch. Persists the choice and sets data-theme on <html>.
export default function ThemeToggle() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("theme"); } catch {}
    const isDark = saved ? saved === "dark" : true;
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    setTimeout(() => setDark(isDark), 0);
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem("theme", next ? "dark" : "light"); } catch {}
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="w-9 h-9 rounded-full border border-line bg-paper-2 flex items-center justify-center text-char hover:border-char/30 transition-colors cursor-pointer"
    >
      {dark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}
