"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type DropdownOption<T extends string = string> = {
  value: T;
  label: string;
  sub?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
};

export default function Dropdown<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select…",
  label,
  align = "left",
  disabled = false,
  className = "",
}: {
  value: T;
  onChange: (value: T) => void;
  options: DropdownOption<T>[];
  placeholder?: string;
  label?: string;
  align?: "left" | "right";
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Suggested by Claude: the menu is portalled + position:fixed so modal/card overflow can't clip it
  // and it always sits above modals (z-[1000] > modal z-50 / confirm z-[100]).
  const [pos, setPos] = useState<React.CSSProperties>({});

  const place = () => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const up = spaceBelow < 220 && rect.top > spaceBelow;
    setPos({
      position: "fixed",
      minWidth: rect.width,
      ...(align === "right" ? { right: window.innerWidth - rect.right } : { left: rect.left }),
      ...(up ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
    });
  };

  const toggle = () => {
    if (!open) place();
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        className={`w-full inline-flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-sm text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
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

      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={pos}
          className={`w-56 max-h-64 overflow-y-auto z-[1000] rounded-xl border border-line popover-solid p-1.5 shadow-[0_18px_40px_rgba(9,9,11,0.18)] animate-[popIn_.16s_ease-out]`}
        >
          {options.map((opt) => {
            const on = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                disabled={opt.disabled}
                aria-selected={on}
                onClick={() => {
                  if (opt.disabled) return;
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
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
        </div>,
        (ref.current?.closest(".app-surface") as HTMLElement | null) ?? document.body
      )}
    </div>
  );
}
