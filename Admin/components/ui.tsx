"use client";

import Link from "next/link";
import { X, Loader2 } from "lucide-react";
import { Loader } from "@/components/brand/Logo";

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
        <h1 className="font-label font-bold text-2xl tracking-tight mt-1.5 truncate">{title}</h1>
        {sub && <p className="text-stone mt-1 max-w-3xl">{sub}</p>}
      </div>
      {action && <div className="flex gap-2 shrink-0">{action}</div>}
    </header>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("card", className)}>{children}</div>;
}

export const btn = {
  primary: "font-label rounded-lg inline-flex items-center justify-center gap-2 bg-brand text-paper-2 px-4 py-2.5 text-sm hover:brightness-95 transition disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed",
  ghost: "font-label rounded-lg inline-flex items-center justify-center gap-2 card px-4 py-2.5 text-sm hover:border-brand hover:text-brand transition-colors cursor-pointer disabled:opacity-40",
  danger: "font-label rounded-lg inline-flex items-center justify-center gap-2 border border-brand/50 text-brand px-3 py-2.5 text-sm hover:bg-brand hover:text-paper-2 transition-colors cursor-pointer disabled:opacity-40",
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
export function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, "cursor-pointer", p.className)} />;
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

/** Stat tile — same as the teacher app's. */
export function Stat({ label, value, hint, icon: Icon, className }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ComponentType<{ className?: string }>; className?: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-stone">{label}</p>
        {Icon && <Icon className="size-4 text-stone" />}
      </div>
      <p className={cx("font-label font-bold text-[28px] leading-none mt-2 tabular-nums", className)}>{value}</p>
      {hint && <p className="text-xs text-stone mt-1">{hint}</p>}
    </div>
  );
}

export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-char/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div className={cx("card w-full max-h-[90vh] overflow-auto shadow-xl", wide ? "max-w-3xl" : "max-w-lg")} onClick={(e) => e.stopPropagation()}>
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
