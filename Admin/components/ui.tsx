"use client";

import { X, Loader2 } from "lucide-react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-stone mt-1">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("bg-paper-2 border border-line rounded-xl", className)}>{children}</div>;
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger"; loading?: boolean };
export function Button({ variant = "primary", loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:opacity-50",
        variant === "primary" && "bg-brand text-white hover:brightness-95",
        variant === "ghost" && "border border-line hover:bg-paper",
        variant === "danger" && "text-red-700 border border-red-200 hover:bg-red-50",
        className
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-stone uppercase tracking-wide">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="text-xs text-stone mt-1 block">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(inputCls, "font-mono", p.className)} />;
}
export function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, p.className)} />;
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-start gap-3 text-left w-full">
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
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-paper border border-line text-stone",
        tone === "brand" && "bg-brand/10 text-brand",
        tone === "warn" && "bg-amber-100 text-amber-800"
      )}
    >
      {children}
    </span>
  );
}

export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4" onClick={onClose}>
      <div className={cx("bg-paper-2 rounded-xl border border-line w-full max-h-[90vh] overflow-auto", wide ? "max-w-3xl" : "max-w-lg")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="text-stone hover:text-char"><X className="size-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-sm text-stone py-12">{children}</div>;
}

export function Spinner() {
  return <div className="flex justify-center py-12"><Loader2 className="size-5 animate-spin text-stone" /></div>;
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return children ? <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{children}</p> : null;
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
        <thead><tr className="text-xs text-stone uppercase tracking-wide border-b border-line bg-paper/60 text-left">
          {head.map((h, i) => <th key={i} className={`px-5 py-3 font-medium ${i === head.length - 1 ? "text-right" : ""}`}>{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
