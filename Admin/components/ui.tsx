"use client";

import React from "react";
import Link from "next/link";
import { X, Loader2 } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import Dropdown, { type DropdownOption } from "@/components/Dropdown";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Same header as the teacher app: breadcrumb, bold label-font title, actions on the right. */
export function PageHeader({ title, sub, action, crumbs }: {
  title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; crumbs?: { label: string; href?: string }[];
}) {
  const trail = crumbs || [{ label: "Admin", href: "/dashboard" }, { label: typeof title === "string" ? title : "" }];
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="font-label text-xs uppercase tracking-[0.18em] text-stone flex flex-wrap gap-2">
          {trail.filter((c) => c.label).map((c, i) => (
            <span key={i} className="flex gap-2">
              {i > 0 && <span>/</span>}
              {c.href ? <Link href={c.href} className="hover:text-brand">{c.label}</Link> : <span className="text-brand">{c.label}</span>}
            </span>
          ))}
        </nav>
        <h1 className="font-sans font-semibold text-2xl sm:text-[26px] tracking-tight text-char mt-1.5 truncate">{title}</h1>
        {sub && <p className="text-sm text-stone mt-1 max-w-3xl">{sub}</p>}
      </div>
      {action && <div className="flex gap-2 shrink-0">{action}</div>}
    </header>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <SpotlightCard variant="surface" className={className}>{children}</SpotlightCard>;
}

export const btn = {
  primary: "rounded-xl inline-flex items-center justify-center gap-2 bg-brand text-paper-2 px-4 py-2 text-sm font-medium hover:brightness-95 transition-all disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed active:scale-[0.985]",
  ghost: "rounded-xl inline-flex items-center justify-center gap-2 border border-line bg-paper-2 text-char px-4 py-2 text-sm font-medium hover:border-char/30 transition-all cursor-pointer disabled:opacity-40 active:scale-[0.985]",
  danger: "rounded-xl inline-flex items-center justify-center gap-2 border border-red-500/40 text-red-500 px-3 py-2 text-sm font-medium hover:bg-red-600 hover:text-white transition-all cursor-pointer disabled:opacity-40 active:scale-[0.985]",
};

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger"; loading?: boolean };
export function Button({ variant = "primary", loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button {...rest} disabled={disabled || loading} className={cx(btn[variant], className)}>
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-stone mb-1.5">{label}</span>
      {children}
      {hint && <span className="text-xs text-stone mt-1.5 block">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full bg-paper border border-line rounded-lg px-3 py-2.5 text-sm outline-none focus:border-brand transition-colors";

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(inputCls, "font-mono text-[13px] leading-relaxed", p.className)} />;
}
function extractOptions(children: React.ReactNode): DropdownOption<string>[] {
  const out: DropdownOption<string>[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === "option") {
      const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement>;
      const val = props.value !== undefined ? String(props.value) : String(props.children ?? "");
      const lbl = typeof props.children === "string" || typeof props.children === "number"
        ? String(props.children)
        : React.Children.toArray(props.children).map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : "")).join("");
      out.push({ value: val, label: lbl || val, disabled: props.disabled });
    } else if (child.type === React.Fragment || child.type === "optgroup") {
      const props = child.props as { children?: React.ReactNode };
      out.push(...extractOptions(props.children));
    }
  });
  return out;
}

export function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const options = extractOptions(p.children);
  const val = p.value !== undefined ? String(p.value) : p.defaultValue !== undefined ? String(p.defaultValue) : "";
  return (
    <Dropdown
      value={val}
      disabled={p.disabled}
      label={p["aria-label"] || p.title}
      className={cx("w-full", p.className)}
      options={options}
      onChange={(next) => {
        p.onChange?.({
          target: { value: next },
          currentTarget: { value: next },
        } as React.ChangeEvent<HTMLSelectElement>);
      }}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-start gap-3 text-left w-full cursor-pointer">
      <span className={cx("mt-0.5 h-5 w-9 shrink-0 rounded-full p-0.5 transition", checked ? "bg-brand" : "bg-line")}>
        <span className={cx("block size-4 rounded-full bg-white transition", checked && "translate-x-4")} />
      </span>
      <span>
        <span className="text-sm font-medium block">{label}</span>
        {hint && <span className="text-xs text-stone">{hint}</span>}
      </span>
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "brand" | "warn" }) {
  return (
    <span className={cx(
      "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
      tone === "neutral" && "bg-paper border border-line text-stone",
      tone === "brand" && "bg-brand/12 text-brand",
      tone === "warn" && "bg-amber-500/12 text-amber-700"
    )}>
      {children}
    </span>
  );
}

/** Stat tile — React Bits SpotlightCard KPI tile. */
export function Stat({ label, value, hint, icon: Icon, className, href }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ComponentType<{ className?: string }>; className?: string; href?: string }) {
  const inner = (
    <SpotlightCard variant="surface" className={cx("p-4 h-full", href && "transition-transform duration-200 group-hover:-translate-y-0.5 cursor-pointer")}>
      <div className="flex items-center justify-between gap-2">
        <p className={cx("text-xs font-medium text-stone truncate", href && "group-hover:text-brand transition-colors")}>
          {label} {href && <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>}
        </p>
        {Icon && (
          <span className="w-8 h-8 rounded-xl border border-line bg-paper text-brand flex items-center justify-center shrink-0">
            <Icon className="size-4" />
          </span>
        )}
      </div>
      <p className={cx("font-semibold text-[26px] leading-none tracking-tight mt-2.5 tabular-nums text-char", className)}>{value}</p>
      {hint && <p className="text-[11px] text-stone mt-1.5 truncate">{hint}</p>}
    </SpotlightCard>
  );
  return href ? <Link href={href} className="block group cursor-pointer">{inner}</Link> : inner;
}

export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_.15s_ease-out]" onClick={onClose}>
      <div className={cx("modal-panel rounded-2xl border border-line bg-paper-2 w-full max-h-[90vh] overflow-visible shadow-2xl animate-[popIn_.16s_ease-out]", wide ? "max-w-3xl" : "max-w-lg")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <h2 className="font-label font-bold">{title}</h2>
          <button onClick={onClose} className="text-stone hover:text-char cursor-pointer"><X className="size-4" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

/** Empty state; inside a card it renders flat, on its own it gets the dashed box. */
export function Empty({ children, title, boxed }: { children?: React.ReactNode; title?: string; boxed?: boolean }) {
  return (
    <div className={cx("text-center px-6 py-12", boxed && "rounded-xl border border-dashed border-line bg-paper-2")}>
      {title && <p className="font-label font-semibold">{title}</p>}
      {children && <div className={cx("text-sm text-stone", title && "mt-2")}>{children}</div>}
    </div>
  );
}

export function Spinner() {
  return <div className="flex justify-center py-16"><Loader size={36} /></div>;
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return children ? <p role="alert" className="rounded-lg border border-brand/40 text-brand px-4 py-3 text-sm">{children}</p> : null;
}

/** Underlined tab strip used on detail pages. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-6 border-b border-line mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)}
          className={cx("-mb-px pb-3 text-sm whitespace-nowrap border-b-2 cursor-pointer transition-colors font-label", value === k ? "border-brand text-char font-semibold" : "border-transparent text-stone hover:text-char")}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Parse "Name <email>", "email, name" or bare emails — one per line / comma. */
export function parseEmails(text: string) {
  return text
    .split(/[\n;]+/)
    .flatMap((line) => (line.includes("<") ? [line] : line.split(",")))
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^(.*)<(.+)>$/);
      if (m) return { name: m[1].trim(), email: m[2].trim().toLowerCase() };
      return { name: "", email: s.toLowerCase() };
    })
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email));
}

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
          {head.map((h, i) => <th key={i} className={`px-5 py-3 font-medium ${i === head.length - 1 ? "text-right" : ""}`}>{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
