"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type DropdownOption<T extends string = string> = {
  value: T;
  label: string;
  sub?: string;
  icon?: React.ReactNode;
};

export default function Dropdown<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select…",
  label,
  align = "left",
  className = "",
}: {
  value: T;
  onChange: (value: T) => void;
  options: DropdownOption<T>[];
  placeholder?: string;
  label?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        className={`w-full inline-flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-sm text-left transition-all cursor-pointer ${
          open
            ? "border-rust bg-paper-2 ring-2 ring-rust/15"
            : "border-line bg-paper-2 hover:border-char/30"
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {active?.icon && <span className="text-stone shrink-0">{active.icon}</span>}
          <span className={`truncate ${active ? "text-char font-medium" : "text-stone"}`}>
            {active ? active.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={`text-stone shrink-0 transition-transform duration-200 ${open ? "rotate-180 text-rust" : ""}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${align === "right" ? "right-0" : "left-0"} mt-1.5 min-w-full w-56 max-h-64 overflow-y-auto z-50 rounded-xl border border-line bg-paper-2 p-1.5 shadow-[0_18px_40px_rgba(9,9,11,0.14)] animate-[popIn_.16s_ease-out]`}
        >
          {options.map((opt) => {
            const on = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer ${
                  on ? "bg-rust/10 text-rust font-medium" : "text-char hover:bg-line/40"
                }`}
              >
                {opt.icon && <span className="shrink-0 opacity-80">{opt.icon}</span>}
                <span className="flex-1 min-w-0">
                  <span className="block truncate">{opt.label}</span>
                  {opt.sub && <span className="block text-[11px] text-stone truncate">{opt.sub}</span>}
                </span>
                {on && <Check size={14} className="text-rust shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
