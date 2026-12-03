"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CalendarDays, FilePen, Mic, MapPin, School, List, LayoutGrid, X } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";

type CalItem = {
  kind: "event" | "assignment" | "viva";
  _id: string;
  title: string;
  at: string;
  end?: string | null;
  location?: string;
  description?: string;
  meta?: string;
  classIds: string[];
  href: string;
};
type Cls = { _id: string; name: string };

const KIND = {
  event: { label: "Events", I: CalendarDays, bar: "bg-[#3b6ea5]", soft: "bg-[#3b6ea5]/12 text-[#3b6ea5] border-[#3b6ea5]/30" },
  assignment: { label: "Assignments due", I: FilePen, bar: "bg-[#c4622d]", soft: "bg-rust/10 text-rust border-rust/30" },
  viva: { label: "Vivas due", I: Mic, bar: "bg-[#6b5ca5]", soft: "bg-[#6b5ca5]/12 text-[#6b5ca5] border-[#6b5ca5]/30" },
} as const;

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const fmtTime = (d: string) => new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export default function StudentCalendarView({
  initialClassId = "",
  lockClass = false,
}: {
  initialClassId?: string;
  lockClass?: boolean;
}) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [items, setItems] = useState<CalItem[] | null>(null);
  const [classes, setClasses] = useState<Cls[]>([]);
  const [view, setView] = useState<"month" | "agenda">("month");
  const [cls, setCls] = useState(initialClassId);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [day, setDay] = useState<Date | null>(null);

  useEffect(() => {
    if (lockClass) setCls(initialClassId);
  }, [initialClassId, lockClass]);

  const grid = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  const load = useCallback(() => {
    const from = view === "month" ? grid[0] : new Date(month);
    const to = view === "month" ? new Date(grid[41].getTime() + 864e5) : new Date(month.getFullYear(), month.getMonth() + 3, 1);
    api.get("/api/student/calendar", {
      params: { from: from.toISOString(), to: to.toISOString(), ...(lockClass && initialClassId ? { classId: initialClassId } : {}) },
    })
      .then((r) => {
        setItems(r.data.items || []);
        if (r.data.classrooms?.length) setClasses(r.data.classrooms);
      })
      .catch(() => setItems([]));
    if (!lockClass) {
      api.get("/api/student/classrooms")
        .then((r) => {
          const list = (r.data.classrooms || []).map((c: { _id: string; name: string }) => ({ _id: c._id, name: c.name }));
          if (list.length) setClasses(list);
        })
        .catch(() => {});
    }
  }, [grid, month, view, lockClass, initialClassId]);

  useEffect(() => { load(); }, [load]);

  const shown = useMemo(
    () => (items || []).filter((i) => !hidden.has(i.kind) && (!cls || i.classIds.includes(cls))),
    [items, hidden, cls]
  );

  const byDay = useMemo(() => {
    const m: Record<string, CalItem[]> = {};
    shown.forEach((i) => (m[dayKey(new Date(i.at))] ||= []).push(i));
    return m;
  }, [shown]);

  const cName = (id: string) => classes.find((c) => c._id === id)?.name || "";
  const today = dayKey(new Date());
  const step = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const counts = Object.fromEntries(
    (Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => [
      k,
      (items || []).filter((i) => i.kind === k && (!cls || i.classIds.includes(cls))).length,
    ])
  );

  const selectedDayItems = day ? byDay[dayKey(day)] || [] : [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <button type="button" onClick={() => step(-1)} className="p-2 hover:bg-paper rounded cursor-pointer" aria-label="Previous month"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => step(1)} className="p-2 hover:bg-paper rounded cursor-pointer" aria-label="Next month"><ChevronRight size={16} /></button>
        </div>
        <h2 className="font-label font-bold text-lg min-w-[180px]">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
        <button type="button" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setDay(d); }}
          className="font-label text-xs border border-line rounded-lg px-3 py-1.5 hover:border-rust cursor-pointer">
          Today
        </button>

        <div className="flex flex-wrap gap-1.5 mx-auto">
          {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => {
            const K = KIND[k];
            const off = hidden.has(k);
            return (
              <button key={k} type="button" onClick={() => setHidden((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                className={`text-xs border rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5 cursor-pointer ${off ? "border-line text-stone opacity-50" : K.soft}`}>
                <span className={`w-2 h-2 rounded-full ${K.bar}`} /><K.I size={12} />{K.label} · {counts[k]}
              </button>
            );
          })}
        </div>

        {!lockClass && (
          <select value={cls} onChange={(e) => setCls(e.target.value)} className="border border-line bg-paper-2 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-rust cursor-pointer">
            <option value="">All classrooms</option>
            {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        )}

        <div className="flex border border-line rounded-lg overflow-hidden">
          <button type="button" onClick={() => setView("month")} className={`px-2.5 py-1.5 cursor-pointer ${view === "month" ? "bg-char text-paper-2" : ""}`} aria-label="Month view"><LayoutGrid size={14} /></button>
          <button type="button" onClick={() => setView("agenda")} className={`px-2.5 py-1.5 cursor-pointer ${view === "agenda" ? "bg-char text-paper-2" : ""}`} aria-label="Agenda view"><List size={14} /></button>
        </div>
      </div>

      {!items ? (
        <div className="py-20 flex justify-center"><Loader size={36} label="Loading calendar" /></div>
      ) : view === "month" ? (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
          <div className="card overflow-hidden">
            <div className="grid grid-cols-7 border-b border-line bg-paper/60">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="px-3 py-2 font-label text-[11px] uppercase tracking-[0.12em] text-stone">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-line">
              {grid.map((d) => {
                const k = dayKey(d);
                const list = byDay[k] || [];
                const inMonth = d.getMonth() === month.getMonth();
                const isToday = k === today;
                const isSel = day && dayKey(day) === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDay(isSel ? null : d)}
                    className={`min-h-[96px] p-2 text-left flex flex-col gap-1 transition cursor-pointer hover:bg-paper ${
                      !inMonth ? "opacity-45 bg-paper/30" : ""
                    } ${isSel ? "ring-2 ring-inset ring-rust bg-rust/[0.04]" : ""}`}
                  >
                    <span className={`font-label text-xs w-6 h-6 rounded-full flex items-center justify-center ${
                      isToday ? "bg-rust text-white font-bold" : "text-char"
                    }`}>
                      {d.getDate()}
                    </span>
                    <div className="space-y-1 w-full">
                      {list.slice(0, 3).map((it) => (
                        <div key={`${it.kind}:${it._id}`} className={`text-[10px] px-1.5 py-0.5 rounded border truncate ${KIND[it.kind].soft}`}>
                          {it.title}
                        </div>
                      ))}
                      {list.length > 3 && <p className="text-[10px] font-label text-stone px-1">+{list.length - 3} more</p>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day / Upcoming sidebar */}
          <aside className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-label text-xs uppercase tracking-wider text-stone">
                {day ? day.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }) : "Upcoming"}
              </p>
              {day && (
                <button
                  type="button"
                  onClick={() => setDay(null)}
                  className="font-label text-[11px] text-stone hover:text-rust inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={12} /> Clear
                </button>
              )}
            </div>
            {(() => {
              const startOfToday = new Date();
              startOfToday.setHours(0, 0, 0, 0);
              const list = day
                ? selectedDayItems
                : shown
                    .filter((it) => new Date(it.at) >= startOfToday)
                    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
              if (list.length === 0) {
                return (
                  <p className="text-xs text-stone">
                    {day ? "Nothing scheduled on this day." : "No upcoming events or deadlines."}
                  </p>
                );
              }
              return (
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
                  {list.map((it) => {
                    const K = KIND[it.kind];
                    return (
                      <Link key={`d:${it.kind}:${it._id}`} href={it.href} className="block rounded-lg border border-line bg-paper p-3 hover:border-rust transition space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-label px-2 py-0.5 rounded border inline-flex items-center gap-1 ${K.soft}`}>
                            <K.I size={10} /> {K.label}
                          </span>
                          <span className="font-label text-[11px] text-stone">
                            {day
                              ? fmtTime(it.at)
                              : new Date(it.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                          </span>
                        </div>
                        <p className="font-medium text-sm">{it.title}</p>
                        {it.meta && <p className="text-xs text-stone">{it.meta}</p>}
                        {it.location && <p className="text-xs text-stone inline-flex items-center gap-1"><MapPin size={11} /> {it.location}</p>}
                        {!lockClass && it.classIds[0] && (
                          <p className="text-[11px] text-rust inline-flex items-center gap-1"><School size={11} /> {cName(it.classIds[0])}</p>
                        )}
                      </Link>
                    );
                  })}
                </div>
              );
            })()}
          </aside>
        </div>
      ) : (
        /* Agenda view */
        <div className="card divide-y divide-line">
          {shown.length === 0 ? (
            <p className="p-8 text-center text-sm text-stone">No upcoming events or deadlines in this range.</p>
          ) : (
            shown.map((it) => {
              const K = KIND[it.kind];
              return (
                <Link key={`ag:${it.kind}:${it._id}`} href={it.href} className="p-4 flex items-center gap-4 hover:bg-paper transition">
                  <div className="w-14 text-center shrink-0">
                    <p className="font-label text-[10px] uppercase text-stone">{new Date(it.at).toLocaleDateString(undefined, { month: "short" })}</p>
                    <p className="font-label font-bold text-xl leading-none mt-0.5">{new Date(it.at).getDate()}</p>
                  </div>
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${K.soft}`}><K.I size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{it.title}</p>
                    <p className="text-xs text-stone truncate">
                      {fmtTime(it.at)}
                      {!lockClass && it.classIds[0] ? ` · ${cName(it.classIds[0])}` : ""}
                      {it.meta ? ` · ${it.meta}` : ""}
                      {it.location ? ` · ${it.location}` : ""}
                    </p>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
