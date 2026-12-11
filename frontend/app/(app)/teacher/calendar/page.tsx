"use client";
import DateTimePicker from "@/components/teacher/DateTimePicker";

// Teacher calendar across every classroom: events, assignment and viva deadlines.
// Month and agenda views, classroom + type filters, click a day to add an event.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CalendarDays, FilePen, Mic, Plus, X, MapPin, School, List, LayoutGrid } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn, input, errMsg } from "@/components/teacher/classrooms";
import { useUrlState } from "@/components/teacher/useUrlState";
import Dropdown from "@/components/ui/Dropdown";

type Item = { kind: "event" | "assignment" | "viva"; _id: string; title: string; at: string; end?: string | null; location?: string; description?: string; meta?: string; classIds: string[]; groups?: string[]; href: string };
type Cls = { _id: string; name: string };

const KIND = {
  event: { label: "Events", I: CalendarDays, bar: "bg-[#3b6ea5]", soft: "bg-[#3b6ea5]/12 text-[#3b6ea5] border-[#3b6ea5]/30" },
  assignment: { label: "Assignments due", I: FilePen, bar: "bg-[#c4622d]", soft: "bg-rust/10 text-rust border-rust/30" },
  viva: { label: "Vivas due", I: Mic, bar: "bg-[#6b5ca5]", soft: "bg-[#6b5ca5]/12 text-[#6b5ca5] border-[#6b5ca5]/30" },
} as const;
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const time = (d: string) => new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

export default function CalendarPage() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [items, setItems] = useState<Item[] | null>(null);
  const [classes, setClasses] = useState<Cls[]>([]);
  const [error, setError] = useState("");
  const [view, setView] = useUrlState<"month" | "agenda">("view", "month");
  const [cls, setCls] = useUrlState<string>("class", "");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [day, setDay] = useState<Date | null>(null);
  const [creating, setCreating] = useState<Date | null>(null);

  const grid = useMemo(() => {
    const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [month]);

  const load = useCallback(() => {
    const from = view === "month" ? grid[0] : new Date(month);
    const to = view === "month" ? new Date(grid[41].getTime() + 864e5) : new Date(month.getFullYear(), month.getMonth() + 3, 1);
    api.get("/api/teacher/calendar", { params: { from: from.toISOString(), to: to.toISOString() } })
      .then((r) => { setItems(r.data.items); setClasses(r.data.classrooms); })
      .catch((e) => { setError(errMsg(e, "Couldn't load the calendar")); setItems([]); });
  }, [grid, month, view]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (items || []).filter((i) => !hidden.has(i.kind) && (!cls || i.classIds.includes(cls))), [items, hidden, cls]);
  const byDay = useMemo(() => { const m: Record<string, Item[]> = {}; shown.forEach((i) => (m[key(new Date(i.at))] ||= []).push(i)); return m; }, [shown]);
  const cName = (id: string) => classes.find((c) => c._id === id)?.name || "";
  const today = key(new Date());
  const step = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const counts = Object.fromEntries((Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => [k, (items || []).filter((i) => i.kind === k && (!cls || i.classIds.includes(cls))).length]));

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-4">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Calendar" }]} title="Calendar"
        sub="Events, assignment deadlines and viva deadlines across your classrooms."
        actions={<button onClick={() => setCreating(new Date())} className={btn.primary}><Plus size={15} /> New event</button>} />
      {error && <p className="border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}

      {/* Toolbar */}
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <button onClick={() => step(-1)} className="p-2 hover:bg-paper cursor-pointer" aria-label="Previous"><ChevronLeft size={16} /></button>
          <button onClick={() => step(1)} className="p-2 hover:bg-paper cursor-pointer" aria-label="Next"><ChevronRight size={16} /></button>
        </div>
        <h2 className="font-label font-bold text-lg min-w-[190px]">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
        <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="font-label text-xs border border-line px-3 py-1.5 hover:border-rust cursor-pointer">Today</button>
        <div className="flex flex-wrap gap-1.5 mx-auto">
          {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => {
            const K = KIND[k]; const off = hidden.has(k);
            return (
              <button key={k} onClick={() => setHidden((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                className={`text-xs border px-2.5 py-1 inline-flex items-center gap-1.5 cursor-pointer ${off ? "border-line text-stone opacity-50" : K.soft}`}>
                <span className={`w-2 h-2 ${K.bar}`} /><K.I size={12} />{K.label} · {counts[k]}
              </button>
            );
          })}
        </div>
        <Dropdown
          value={cls}
          onChange={setCls}
          label="Classroom"
          options={[
            { value: "", label: "All classrooms" },
            ...classes.map((c) => ({ value: c._id, label: c.name })),
          ]}
        />
        <div className="flex border border-line">
          <button onClick={() => setView("month")} className={`px-2.5 py-1.5 cursor-pointer ${view === "month" ? "bg-char text-paper-2" : ""}`} aria-label="Month view"><LayoutGrid size={14} /></button>
          <button onClick={() => setView("agenda")} className={`px-2.5 py-1.5 cursor-pointer ${view === "agenda" ? "bg-char text-paper-2" : ""}`} aria-label="Agenda view"><List size={14} /></button>
        </div>
      </div>

      {!items ? <div className="py-24 flex justify-center"><Loader size={44} /></div> : view === "month" ? (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
          <div className="card overflow-hidden">
            <div className="grid grid-cols-7 border-b border-line bg-paper/60">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-3 py-2 font-label text-[11px] uppercase tracking-[0.12em] text-stone">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {grid.map((d, i) => {
                const k = key(d); const list = byDay[k] || []; const out = d.getMonth() !== month.getMonth();
                const sel = day && key(day) === k; const past = d < new Date(new Date().setHours(0, 0, 0, 0));
                return (
                  <div key={k} onClick={() => setDay(d)}
                    className={`group min-h-[118px] p-1.5 border-line cursor-pointer transition-colors ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${out ? "bg-paper/50" : ""} ${sel ? "!bg-rust/[0.06] ring-1 ring-inset ring-rust/40" : "hover:bg-paper/60"}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-xs w-6 h-6 flex items-center justify-center ${k === today ? "bg-rust text-white font-bold" : out ? "text-stone/50" : "text-char"}`}>{d.getDate()}</span>
                      {!past && <button onClick={(e) => { e.stopPropagation(); setCreating(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10)); }} className="opacity-0 group-hover:opacity-100 text-stone hover:text-rust cursor-pointer" aria-label="Add event"><Plus size={13} /></button>}
                    </div>
                    <div className="space-y-0.5">
                      {list.slice(0, 3).map((it) => {
                        const K = KIND[it.kind];
                        return (
                          <Link key={`${it.kind}-${it._id}`} href={it.href} onClick={(e) => e.stopPropagation()} title={`${it.title} · ${time(it.at)}`}
                            className={`flex items-center gap-1 text-[11px] leading-tight px-1.5 py-0.5 border-l-2 truncate hover:brightness-95 ${K.soft}`} style={{ borderLeftColor: "currentColor" }}>
                            <span className="font-label shrink-0 opacity-80">{time(it.at)}</span><span className="truncate">{it.title}</span>
                          </Link>
                        );
                      })}
                      {list.length > 3 && <span className="block text-[11px] text-stone px-1">+{list.length - 3} more</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="space-y-4 xl:sticky xl:top-6">
            <DayPanel day={day || new Date()} items={byDay[key(day || new Date())] || []} cName={cName} onAdd={(d) => setCreating(d)} />
            <Upcoming items={shown.filter((i) => new Date(i.at) >= new Date())} cName={cName} />
          </aside>
        </div>
      ) : (
        <Agenda items={shown.filter((i) => new Date(i.at) >= month)} cName={cName} />
      )}

      {creating && <NewEvent day={creating} classes={classes} defaultClass={cls} onClose={() => setCreating(null)} onDone={() => { setCreating(null); load(); }} />}
    </div>
  );
}

function Row({ it, cName }: { it: Item; cName: (id: string) => string }) {
  const K = KIND[it.kind];
  return (
    <Link href={it.href} className="flex items-start gap-3 p-3 hover:bg-paper/60">
      <span className={`w-8 h-8 flex items-center justify-center shrink-0 border ${K.soft}`}><K.I size={14} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium truncate">{it.title}</span>
        <span className="block text-[11px] text-stone">
          {it.kind === "event" ? `${time(it.at)}${it.end ? ` – ${time(it.end)}` : ""}` : `due ${time(it.at)}`}
          {it.meta ? ` · ${it.meta}` : ""}{it.location ? <span className="inline-flex items-center gap-0.5 ml-1"><MapPin size={9} />{it.location}</span> : null}
        </span>
        <span className="flex flex-wrap gap-1 mt-1">
          {it.classIds.map((c) => <span key={c} className="text-[10px] bg-[#2f6f6a]/10 text-[#2f6f6a] px-1.5 py-0.5 inline-flex items-center gap-0.5"><School size={9} />{cName(c)}</span>)}
          {(it.groups || []).map((g) => <span key={g} className="text-[10px] bg-[#6b5ca5]/10 text-[#6b5ca5] px-1.5 py-0.5">{g}</span>)}
        </span>
      </span>
    </Link>
  );
}

function DayPanel({ day, items, cName, onAdd }: { day: Date; items: Item[]; cName: (id: string) => string; onAdd: (d: Date) => void }) {
  const past = day < new Date(new Date().setHours(0, 0, 0, 0));
  return (
    <div className="card overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex items-center gap-3">
        <span className="w-12 text-center border border-line"><span className="block bg-rust text-white text-[10px] font-label uppercase py-0.5">{day.toLocaleDateString(undefined, { month: "short" })}</span><span className="block text-lg font-semibold leading-8">{day.getDate()}</span></span>
        <div className="flex-1"><p className="font-semibold">{day.toLocaleDateString(undefined, { weekday: "long" })}</p><p className="text-xs text-stone">{items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : "Nothing scheduled"}</p></div>
        {!past && <button onClick={() => onAdd(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10))} className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer"><Plus size={12} /> Event</button>}
      </div>
      <div className="divide-y divide-line">{items.map((it) => <Row key={`${it.kind}-${it._id}`} it={it} cName={cName} />)}</div>
    </div>
  );
}

function Upcoming({ items, cName }: { items: Item[]; cName: (id: string) => string }) {
  return (
    <div className="card overflow-hidden">
      <p className="px-4 py-3 border-b border-line font-semibold text-sm">Coming up</p>
      {items.length ? <div className="divide-y divide-line max-h-[420px] overflow-y-auto">{items.slice(0, 12).map((it) => <Row key={`${it.kind}-${it._id}`} it={it} cName={cName} />)}</div>
        : <p className="px-4 py-4 text-sm text-stone">Nothing coming up.</p>}
    </div>
  );
}

function Agenda({ items, cName }: { items: Item[]; cName: (id: string) => string }) {
  const days = useMemo(() => {
    const m = new Map<string, { d: Date; list: Item[] }>();
    items.forEach((i) => { const d = new Date(i.at); const k = key(d); if (!m.has(k)) m.set(k, { d, list: [] }); m.get(k)!.list.push(i); });
    return [...m.values()];
  }, [items]);
  if (!days.length) return <div className="card p-10 text-center text-sm text-stone">Nothing scheduled in the next three months.</div>;
  return (
    <div className="card divide-y divide-line">
      {days.map(({ d, list }) => (
        <div key={key(d)} className="grid md:grid-cols-[160px_minmax(0,1fr)]">
          <div className="px-4 py-3 md:border-r border-line">
            <p className="font-label text-2xl font-bold leading-none">{d.getDate()}</p>
            <p className="text-xs text-stone mt-1">{d.toLocaleDateString(undefined, { weekday: "long", month: "short", year: "numeric" })}</p>
          </div>
          <div className="divide-y divide-line">{list.map((it) => <Row key={`${it.kind}-${it._id}`} it={it} cName={cName} />)}</div>
        </div>
      ))}
    </div>
  );
}

function NewEvent({ day, classes, defaultClass, onClose, onDone }: { day: Date; classes: Cls[]; defaultClass: string; onClose: () => void; onDone: () => void }) {
  const start0 = new Date(Math.max(day.getTime(), Date.now() + 5 * 6e4));
  const [classId, setClassId] = useState(defaultClass || classes[0]?._id || "");
  const [title, setTitle] = useState("");
  const [startAt, setStartAt] = useState(local(start0));
  const [endAt, setEndAt] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = (e: React.MouseEvent<HTMLInputElement>) => { try { e.currentTarget.showPicker(); } catch {} };
  const save = async () => {
    if (new Date(startAt) < new Date()) return setError("The event can't start in the past.");
    if (endAt && new Date(endAt) <= new Date(startAt)) return setError("End must be after the start.");
    setBusy(true); setError("");
    try { await api.post(`/api/teacher/classrooms/${classId}/events`, { title, startAt: new Date(startAt).toISOString(), endAt: endAt ? new Date(endAt).toISOString() : null, location, description }); onDone(); }
    catch (e) { setError(errMsg(e, "Couldn't create the event")); setBusy(false); }
  };
  const label = "block text-xs font-medium text-stone mb-1.5";
  const min = local(new Date());
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[8vh] bg-char/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal-panel w-full max-w-lg p-5 space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold flex items-center gap-2"><CalendarDays size={16} className="text-[#3b6ea5]" /> New event</h2><button onClick={onClose} className="p-1.5 text-stone hover:bg-paper cursor-pointer"><X size={16} /></button></div>
        <div className="block"><span className={label}>Classroom *</span>
          <Dropdown
            value={classId}
            onChange={setClassId}
            label="Classroom"
            className="w-full"
            options={classes.map((c) => ({ value: c._id, label: c.name }))}
          />
        </div>
        <label className="block"><span className={label}>Title *</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Mid-term test, Lab session" className={input} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={label}>Starts</span><DateTimePicker clearable={false} value={startAt} onChange={setStartAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} /></label>
          <label className="block"><span className={label}>Ends (optional)</span><DateTimePicker value={endAt} onChange={setEndAt} min={startAt || new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} placeholder="Optional" /></label>
        </div>
        <label className="block"><span className={label}>Room or meeting link</span><input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} className={input} /></label>
        <label className="block"><span className={label}>Details</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={2000} className={`${input} resize-none`} /></label>
        {error && <p className="text-xs text-rust">{error}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className={btn.ghost}>Cancel</button><button onClick={save} disabled={!title.trim() || !classId || busy} className={btn.primary}>{busy && <Loader size={14} />} Add to calendar</button></div>
      </div>
    </div>
  );
}
