"use client";

// Date + time picker with an explicit "Set" button (the browser's native picker has none).
// Value format matches <input type="datetime-local">: "YYYY-MM-DDTHH:mm" or "" for empty.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");
const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parse = (s?: string) => (s ? new Date(s) : null);
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export default function DateTimePicker({ value, onChange, min, placeholder = "Pick date & time", clearable = true, className = "" }: {
  value: string; onChange: (v: string) => void; min?: string; placeholder?: string; clearable?: boolean; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const minD = parse(min);
  const init = () => { const v = parse(value); if (v) return v; const d = new Date(Math.max(Date.now(), minD?.getTime() || 0)); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return d; };
  const [draft, setDraft] = useState<Date>(init);
  const [month, setMonth] = useState(() => new Date(draft.getFullYear(), draft.getMonth(), 1));
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Popover floats above everything (portal) at a fixed spot next to the field, so modals /
  // scroll areas can't clip it; it flips above and slides left when there's no room.
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect(); if (!r) return;
      const W = 300, H = pop.current?.offsetHeight || 420, gap = 4, m = 8;
      const below = window.innerHeight - r.bottom - gap - m >= H || r.top < H + gap + m;
      const top = below ? Math.min(r.bottom + gap, window.innerHeight - H - m) : r.top - H - gap;
      const left = Math.max(m, Math.min(r.left, window.innerWidth - W - m));
      setPos({ top: Math.max(m, top), left });
    };
    place();
    const raf = requestAnimationFrame(place); // re-measure once the popover has its real height
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { const t = e.target as Node; if (!box.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const openIt = () => { const d = init(); setDraft(d); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setOpen(true); };
  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const minDay = minD ? new Date(minD.getFullYear(), minD.getMonth(), minD.getDate()) : null;

  const h12 = draft.getHours() % 12 || 12;
  const pm = draft.getHours() >= 12;
  const setTime = (h: number, m: number, isPm: boolean) => { const d = new Date(draft); d.setHours((h % 12) + (isPm ? 12 : 0), m, 0, 0); setDraft(d); };
  const pickDay = (day: Date) => { const d = new Date(draft); d.setFullYear(day.getFullYear(), day.getMonth(), day.getDate()); setDraft(d); };
  const tooEarly = !!(minD && draft < minD);
  const v = parse(value);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => (open ? setOpen(false) : openIt())}
        className={`w-full flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-sm text-left cursor-pointer hover:border-char/30 transition-colors ${open ? "border-rust" : ""} ${className}`}>
        <CalendarDays size={14} className="text-stone shrink-0" />
        <span className={`flex-1 truncate ${v ? "" : "text-stone"}`}>{v ? v.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : placeholder}</span>
        {clearable && v && <span role="button" onClick={(e) => { e.stopPropagation(); onChange(""); }} className="text-stone hover:text-rust" aria-label="Clear"><X size={13} /></span>}
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div ref={pop} style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999 }} className="z-[100] w-[300px] card p-3 shadow-xl animate-[popIn_.12s_ease]">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1 hover:bg-paper cursor-pointer" aria-label="Previous month"><ChevronLeft size={15} /></button>
            <span className="text-sm font-semibold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
            <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1 hover:bg-paper cursor-pointer" aria-label="Next month"><ChevronRight size={15} /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-[10px] font-label text-stone mb-1">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-0.5">
            {days.map((d) => {
              const disabled = !!(minDay && d < minDay);
              const sel = sameDay(d, draft); const out = d.getMonth() !== month.getMonth(); const today = sameDay(d, new Date());
              return (
                <button type="button" key={d.toISOString()} disabled={disabled} onClick={() => pickDay(d)}
                  className={`h-8 text-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-25 ${sel ? "bg-rust text-white font-semibold" : today ? "text-rust font-semibold hover:bg-paper" : out ? "text-stone/60 hover:bg-paper" : "hover:bg-paper"}`}>
                  {d.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-3 border-t border-line flex items-center gap-2">
            <span className="text-xs text-stone mr-auto">Time</span>
            <select value={h12} onChange={(e) => setTime(Number(e.target.value), draft.getMinutes(), pm)} className="border border-line bg-paper px-2 py-1 text-sm cursor-pointer">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{pad(h)}</option>)}
            </select>
            <span>:</span>
            <select value={draft.getMinutes()} onChange={(e) => setTime(h12, Number(e.target.value), pm)} className="border border-line bg-paper px-2 py-1 text-sm cursor-pointer">
              {Array.from({ length: 12 }, (_, i) => i * 5).concat(draft.getMinutes() % 5 ? [draft.getMinutes()] : []).sort((a, b) => a - b).map((m) => <option key={m} value={m}>{pad(m)}</option>)}
            </select>
            <div className="flex border border-line">
              {[false, true].map((p) => <button type="button" key={String(p)} onClick={() => setTime(h12, draft.getMinutes(), p)} className={`px-2 py-1 text-xs cursor-pointer ${pm === p ? "bg-char text-paper-2" : ""}`}>{p ? "PM" : "AM"}</button>)}
            </div>
          </div>

          {tooEarly && <p className="mt-2 text-[11px] text-rust">Pick a time after {minD!.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.</p>}
          <div className="mt-3 flex items-center gap-2">
            {clearable && <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="text-xs text-stone hover:text-rust cursor-pointer mr-auto">Clear</button>}
            <button type="button" onClick={() => setOpen(false)} className="text-xs border border-line px-3 py-1.5 hover:border-char/30 cursor-pointer ml-auto">Cancel</button>
            <button type="button" disabled={tooEarly} onClick={() => { onChange(toStr(draft)); setOpen(false); }} className="text-xs bg-rust text-white px-3 py-1.5 hover:bg-rust-dark cursor-pointer disabled:opacity-40">Set</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
