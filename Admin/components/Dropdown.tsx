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
            ? "border-brand bg-paper-2 ring-2 ring-brand/15 text-char"
            : "border-line bg-paper-2 text-char hover:border-brand/50"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {active?.icon}
          <span className={`truncate ${active ? "text-char" : "text-stone"}`}>
            {active ? active.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={`text-stone shrink-0 transition-transform duration-150 ${open ? "rotate-180 text-brand" : ""}`}
        />
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={pos}
          aria-label={label}
          className={`z-[1000] w-max max-w-[300px] rounded-2xl border border-line popover-solid p-1.5 shadow-xl animate-[popIn_140ms_ease-out]`}
        >
          <div className="max-h-64 overflow-y-auto space-y-0.5 [scrollbar-width:thin]">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  disabled={opt.disabled}
                  aria-selected={selected}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    selected
                      ? "bg-brand/12 text-brand font-medium"
                      : "text-char hover:bg-paper"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {opt.icon}
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.sub && <span className="block text-[10px] text-stone truncate">{opt.sub}</span>}
                    </span>
                  </span>
                  {selected && <Check size={13} className="text-brand shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>,
        (ref.current?.closest(".app-surface") as HTMLElement | null) ?? document.body
      )}
    </div>
  );
}
