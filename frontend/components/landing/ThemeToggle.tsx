"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

// Black / white theme switch. Persists the choice and sets data-theme on <html>.
export default function ThemeToggle() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("theme");
    } catch {}
    const isDark = saved ? saved !== "light" : true;
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    setTimeout(() => setDark(isDark), 0);
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Switch to white theme" : "Switch to black theme"}
      className="w-9 h-9 rounded-full border border-line bg-paper-2 hover:border-char/30 flex items-center justify-center text-char transition-all cursor-pointer active:scale-95"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
