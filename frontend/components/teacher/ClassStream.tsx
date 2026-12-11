"use client";
import DateTimePicker from "@/components/teacher/DateTimePicker";

// Google-Classroom style stream for one classroom: post announcements, see assignments,
// vivas and docs as they're shared, and a calendar of what's due.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Megaphone, FilePen, Mic, FileText, Pin, PinOff, Trash2, ChevronLeft, ChevronRight, CalendarDays, Send, MapPin, Plus, X, Pencil } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { btn, input, errMsg } from "./classrooms";
import { useConfirm } from "./ConfirmDialog";
import { LoadMore, appendPage, type PageMeta } from "@/components/ui/Pager";
import { createPortal } from "react-dom";
import { useRef } from "react";

type Item =
  | { kind: "announcement"; _id: string; text: string; pinned: boolean; at: string; editedAt: string | null; comments?: Comment[] }
  | { kind: "event"; _id: string; title: string; description: string; location: string; startAt: string; endAt: string | null; at: string; comments?: Comment[] }
  | { kind: "assignment" | "viva" | "doc"; _id: string; title: string; meta: string; dueAt?: string | null; at: string; href: string; comments?: Comment[] };
type Comment = { _id: string; name: string; email: string; role: "teacher" | "student"; text: string; at: string };
type Upcoming = { kind: string; _id: string; title: string; dueAt: string; href?: string };

const KIND = {
  announcement: { I: Megaphone, cls: "bg-rust/10 text-rust", label: "Announcement" },
  assignment: { I: FilePen, cls: "bg-[#d9a441]/15 text-[#8a6417]", label: "Assignment" },
  viva: { I: Mic, cls: "bg-[#6b5ca5]/10 text-[#6b5ca5]", label: "Viva" },
  doc: { I: FileText, cls: "bg-[#2f6f6a]/10 text-[#2f6f6a]", label: "Material" },
  event: { I: CalendarDays, cls: "bg-[#3b6ea5]/12 text-[#3b6ea5]", label: "Event" },
} as const;
const when = (d: string) => new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

type VivaStat = { _id: string; target: number; completed: number; avgScore: number | null; pending: { email: string; name: string }[] };

export default function ClassStream({ classId, className, vivas = [] }: { classId: string; className: string; vivas?: VivaStat[] }) {
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const f = () => { box.current?.focus(); box.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };
    window.addEventListener("focus-announce", f);
    return () => window.removeEventListener("focus-announce", f);
  }, []);
  const [items, setItems] = useState<Item[] | null>(null);
  const [upcoming, setUpcoming] = useState<Upcoming[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | keyof typeof KIND>("all");
  const [confirm, dialog] = useConfirm();
  const [eventDay, setEventDay] = useState<Date | null>(null); // open = create-event form
  useEffect(() => {
    const o = (e: Event) => setEventDay((e as CustomEvent).detail?.day ? new Date((e as CustomEvent).detail.day) : new Date());
    window.addEventListener("open-create-event", o);
    return () => window.removeEventListener("open-create-event", o);
  }, []);
  const delEvent = (id: string) => confirm({ title: "Delete this event?", message: "It disappears from the class calendar.", confirmLabel: "Delete", tone: "danger", icon: "delete",
    onConfirm: async () => { await api.delete(`/api/teacher/events/${id}`); load(); } });

  // Server-side: GET /api/teacher/classrooms/:id/stream?page&limit=20&kind
  const load = useCallback(() => api.get(`/api/teacher/classrooms/${classId}/stream`, { params: { page, limit: 20, kind: filter } })
    .then((r) => { setItems((prev) => appendPage(page, prev, r.data.items)); setUpcoming(r.data.upcoming); setMeta(r.data.pagination || null); })
    .catch((e) => { setError(errMsg(e, "Couldn't load the stream")); setItems([]); }), [classId, page, filter]);
  useEffect(() => {
    load();
    const r = () => load();
    window.addEventListener("synexis:homework-changed", r); window.addEventListener("synexis:assignments-changed", r);
    return () => { window.removeEventListener("synexis:homework-changed", r); window.removeEventListener("synexis:assignments-changed", r); };
  }, [load]);

  const post = async () => {
    setBusy(true); setError("");
    try { await api.post(`/api/teacher/classrooms/${classId}/announcements`, { text }); setText(""); load(); }
    catch (e) { setError(errMsg(e, "Couldn't post")); } finally { setBusy(false); }
  };
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const saveEdit = async () => {
    if (!editing?.text.trim()) return;
    await api.patch(`/api/teacher/announcements/${editing.id}`, { text: editing.text });
    setEditing(null); load();
  };
  const pin = async (id: string, pinned: boolean) => { await api.patch(`/api/teacher/announcements/${id}`, { pinned }); load(); };
  const del = (id: string) => confirm({ title: "Delete this announcement?", message: "Students won't see it anymore.", confirmLabel: "Delete", tone: "danger", icon: "delete",
    onConfirm: async () => { await api.delete(`/api/teacher/announcements/${id}`); load(); } });

  if (!items) return <div className="py-16 flex justify-center"><Loader size={40} /></div>;
  const shown = filter === "all" ? items : items.filter((i) => i.kind === filter);

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
      {dialog}
      <div className="space-y-4 min-w-0">
        {/* Composer */}
        <div className="card p-4 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-full bg-rust/10 text-rust flex items-center justify-center shrink-0"><Megaphone size={16} /></span>
            <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={text ? 3 : 1} maxLength={5000}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) post(); }}
              placeholder={`Announce something to ${className}…`} className={`${input} resize-none flex-1`} />
          </div>
          {text.trim() && (
            <div className="flex items-center justify-end gap-2">
              <span className="text-[11px] text-stone mr-auto">Every student gets a notification · Ctrl+Enter to post</span>
              <button onClick={() => setText("")} className={btn.ghost}>Cancel</button>
              <button onClick={post} disabled={busy} className={btn.primary}>{busy ? <Loader size={14} /> : <Send size={14} />} Post</button>
            </div>
          )}
          {error && <p className="text-xs text-rust">{error}</p>}
        </div>

        {/* Feed */}
        {!shown.length ? (
          <div className="card p-10 text-center text-sm text-stone">Nothing here yet. Post an announcement, or create an assignment or viva.</div>
        ) : <>{shown.map((i) => (
          <div key={`wrap-${i.kind}-${i._id}`}>
            {((): React.ReactNode => {
          const K = KIND[i.kind];
          if (i.kind === "announcement") return (
            <article key={i._id} className={`card p-5 ${i.pinned ? "border-rust/50" : ""}`}>
              <div className="flex items-center gap-3">
                <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${K.cls}`}><K.I size={16} /></span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{K.label}{i.pinned && <span className="ml-2 text-[10px] font-label text-rust uppercase tracking-wide">Pinned</span>}</p>
                  <p className="text-[11px] text-stone">{when(i.at)}{i.editedAt ? " · edited" : ""}</p>
                </div>
                <button onClick={() => setEditing({ id: i._id, text: i.text })} title="Edit" className="p-1.5 rounded-md text-stone hover:text-rust hover:bg-paper cursor-pointer"><Pencil size={14} /></button>
                <button onClick={() => pin(i._id, !i.pinned)} title={i.pinned ? "Unpin" : "Pin to top"} className="p-1.5 rounded-md text-stone hover:text-rust hover:bg-paper cursor-pointer">{i.pinned ? <PinOff size={14} /> : <Pin size={14} />}</button>
                <button onClick={() => del(i._id)} title="Delete" className="p-1.5 rounded-md text-stone hover:text-rust hover:bg-paper cursor-pointer"><Trash2 size={14} /></button>
              </div>
              {editing?.id === i._id ? (
                <div className="mt-3 space-y-2">
                  <textarea autoFocus value={editing.text} onChange={(e) => setEditing({ id: i._id, text: e.target.value })} rows={3} maxLength={5000}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveEdit(); if (e.key === "Escape") setEditing(null); }} className={`${input} resize-none`} />
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setEditing(null)} className={btn.ghost}>Cancel</button>
                    <button onClick={saveEdit} disabled={!editing.text.trim()} className={btn.primary}>Save</button>
                  </div>
                </div>
              ) : <p className="mt-3 text-sm whitespace-pre-wrap">{i.text}</p>}
            </article>
          );
          if (i.kind === "event") return (
            <article key={`event-${i._id}`} className="card p-4 flex items-start gap-3">
              <span className="w-12 shrink-0 rounded-lg border border-[#3b6ea5]/30 text-center overflow-hidden">
                <span className="block bg-[#3b6ea5] text-white text-[10px] font-label uppercase py-0.5">{new Date(i.startAt).toLocaleDateString(undefined, { month: "short" })}</span>
                <span className="block text-lg font-semibold leading-8">{new Date(i.startAt).getDate()}</span>
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{i.title}</p>
                <p className="text-[11px] text-stone">
                  {new Date(i.startAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}
                  {i.endAt ? ` – ${new Date(i.endAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}
                  {i.location && <span className="inline-flex items-center gap-0.5 ml-1.5"><MapPin size={10} />{i.location}</span>}
                </p>
                {i.description && <p className="text-xs text-stone mt-1.5 whitespace-pre-wrap">{i.description}</p>}
              </div>
              <button onClick={() => delEvent(i._id)} title="Delete" className="p-1.5 rounded-md text-stone hover:text-rust hover:bg-paper cursor-pointer"><Trash2 size={14} /></button>
            </article>
          );
          if (i.kind === "viva") {
            const v = vivas.find((x) => x._id === i._id);
            const pct = v?.target ? Math.round((v.completed / v.target) * 100) : 0;
            return (
              <details key={`viva-${i._id}`} className="card group">
                <summary className="list-none cursor-pointer p-4 flex items-center gap-3">
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${K.cls}`}><K.I size={16} /></span>
                  {/* the title opens the viva's detail page (config + every student's result) */}
                  <Link href={`/teacher/vivas/results/${i._id}`} onClick={(e) => e.stopPropagation()} className="flex-1 min-w-0 group/v">
                    <p className="text-sm truncate"><span className="text-stone">Viva:</span> <b className="font-medium group-hover/v:text-rust group-hover/v:underline underline-offset-4">{i.title.replace(/^viva:\s*/i, "")}</b></p>
                    <p className="text-[11px] text-stone truncate">{when(i.at)} · {i.meta}{i.dueAt ? ` · due ${when(i.dueAt)}` : ""}</p>
                  </Link>
                  <Link href={`/teacher/vivas/results/${i._id}`} onClick={(e) => e.stopPropagation()} className="text-xs text-rust hover:underline whitespace-nowrap">Details →</Link>
                  {v && <span className="text-xs text-stone whitespace-nowrap">{v.completed}/{v.target} done{v.avgScore != null ? ` · avg ${v.avgScore}%` : ""}</span>}
                </summary>
                {v && (
                  <div className="px-5 pb-4 pt-3 border-t border-line space-y-3">
                    <div className="h-2 rounded-full bg-line"><div className="h-full rounded-full bg-[#6b5ca5]" style={{ width: `${pct}%` }} /></div>
                    {v.pending.length > 0 ? (
                      <div><p className="text-xs text-stone mb-1.5">Not done yet</p>
                        <div className="flex flex-wrap gap-1.5">{v.pending.map((p) => <Link key={p.email} href={`/teacher/students/${encodeURIComponent(p.email)}`} className="text-xs rounded-full border border-line px-2.5 py-1 hover:border-rust hover:text-rust">{p.name}</Link>)}</div>
                      </div>
                    ) : <p className="text-xs text-[#2f6f6a]">Everyone has completed it.</p>}
                    <Link href={`/teacher/vivas/results/${i._id}`} className="text-xs text-rust hover:underline">See results →</Link>
                  </div>
                )}
              </details>
            );
          }
          return (
            <Link key={`${i.kind}-${i._id}`} href={i.href} className="card p-4 flex items-center gap-3 hover:border-rust/50 transition-colors">
              <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${K.cls}`}><K.I size={16} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate"><span className="text-stone">New {K.label.toLowerCase()}:</span> <b className="font-medium">{i.title}</b></p>
                <p className="text-[11px] text-stone truncate">{when(i.at)} · {i.meta}{i.dueAt ? ` · due ${when(i.dueAt)}` : ""}</p>
              </div>
            </Link>
          );
            })()}
            <Comments classId={classId} item={i} reload={load} />
          </div>
        ))}{meta && <LoadMore page={meta.page} pages={meta.pages} total={meta.total} loading={page > meta.page} onMore={() => setPage(meta.page + 1)} />}</>}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-6">
        <MiniCalendar upcoming={upcoming} onAdd={(d) => setEventDay(d)} />
        {eventDay && <EventForm classId={classId} day={eventDay} onClose={() => setEventDay(null)} onDone={() => { setEventDay(null); load(); }} />}
        <div className="card p-5">
          <h3 className="font-semibold text-sm mb-3">Upcoming</h3>
          {upcoming.filter((u) => new Date(u.dueAt) >= new Date(Date.now() - 864e5)).length ? (
            <ul className="space-y-2.5">
              {upcoming.filter((u) => new Date(u.dueAt) >= new Date(Date.now() - 864e5)).slice(0, 6).map((u) => {
                const K = KIND[u.kind as keyof typeof KIND] || KIND.assignment;
                return (
                  <li key={`${u.kind}-${u._id}`}>
                    <Link href={u.href || "#"} className="flex items-center gap-2.5 text-sm hover:text-rust">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${K.cls}`}><K.I size={13} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate">{u.title}</span><span className="block text-[11px] text-stone">{u.kind === "event" ? "" : "due "}{when(u.dueAt)}</span></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-stone">Nothing due soon.</p>}
        </div>
      </aside>
    </div>
  );
}

function MiniCalendar({ upcoming, onAdd }: { upcoming: Upcoming[]; onAdd: (d: Date) => void }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState<string>("");
  const byDay = useMemo(() => {
    const m: Record<string, Upcoming[]> = {};
    upcoming.forEach((u) => (m[dayKey(new Date(u.dueAt))] ||= []).push(u));
    return m;
  }, [upcoming]);
  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7)); // Monday first
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const today = dayKey(new Date());
  const selItems = sel ? byDay[sel] || [] : [];

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold text-sm flex items-center gap-2"><CalendarDays size={15} className="text-rust" />{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
        <div className="flex">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1 rounded hover:bg-paper cursor-pointer" aria-label="Previous month"><ChevronLeft size={15} /></button>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1 rounded hover:bg-paper cursor-pointer" aria-label="Next month"><ChevronRight size={15} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] font-label text-stone mb-1">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const k = dayKey(d); const due = byDay[k]; const out = d.getMonth() !== month.getMonth();
          return (
            <button key={k} onClick={() => setSel(sel === k ? "" : k)}
              className={`relative h-8 rounded-md text-xs cursor-pointer ${out ? "text-stone/50" : ""} ${k === today ? "font-bold text-rust" : ""} ${sel === k ? "bg-char text-paper-2" : "hover:bg-paper"}`}>
              {d.getDate()}
              {due && <span className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${sel === k ? "bg-paper-2" : "bg-rust"}`} />}
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="mt-3 pt-3 border-t border-line text-xs space-y-1.5">
          {selItems.length ? selItems.map((u) => <Link key={u._id} href={u.href || "#"} className="block truncate hover:text-rust">• {u.title}</Link>) : <p className="text-stone">Nothing on this day.</p>}
          <button onClick={() => { const [y, m, d] = sel.split("-").map(Number); onAdd(new Date(y, m, d, 10, 0)); }} className="text-rust hover:underline inline-flex items-center gap-1 cursor-pointer"><Plus size={11} /> Add event this day</button>
        </div>
      )}
    </div>
  );
}

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

/** Inline "new event" form shown under the calendar. */
function EventForm({ classId, day, onClose, onDone }: { classId: string; day: Date; onClose: () => void; onDone: () => void }) {
  const start0 = new Date(day); if (start0.getHours() === 0) start0.setHours(10, 0);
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
  // Esc closes (unless saving)
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [busy, onClose]);
  if (typeof document === "undefined") return null;
  // Modal (portal to <body> so no parent layout/overflow can clip it)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh] bg-char/40 backdrop-blur-[1px]"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="new-event-title" className="card modal-panel w-full max-w-lg shadow-[0_24px_60px_rgba(28,26,23,0.25)] animate-[popIn_.15s_ease]">
        <header className="px-6 py-4 border-b border-line flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-[#3b6ea5]/10 text-[#3b6ea5] flex items-center justify-center"><CalendarDays size={18} /></span>
          <div className="flex-1 min-w-0">
            <h3 id="new-event-title" className="font-semibold">New event</h3>
            <p className="text-xs text-stone">Shows on this classroom&apos;s calendar and stream</p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close" className="p-1.5 rounded text-stone hover:bg-paper cursor-pointer"><X size={16} /></button>
        </header>
        <div className="px-6 py-5 space-y-3">
          <label className="block text-xs text-stone">Title *
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Mid-term test, Lab session" className={`${input} mt-1 text-sm`} /></label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs text-stone">Starts *<DateTimePicker clearable={false} value={startAt} onChange={setStartAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} /></label>
            <label className="block text-xs text-stone">Ends (optional)<DateTimePicker value={endAt} onChange={setEndAt} min={startAt || new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} placeholder="Optional" /></label>
          </div>
          <label className="block text-xs text-stone">Location
            <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} placeholder="Room or meeting link (optional)" className={`${input} mt-1 text-sm`} /></label>
          <label className="block text-xs text-stone">Details
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000} placeholder="Details (optional)" className={`${input} mt-1 text-sm resize-none`} /></label>
          {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-3 py-2 text-sm">{error}</p>}
        </div>
        <footer className="px-6 py-4 border-t border-line bg-paper/60 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className={btn.ghost}>Cancel</button>
          <button onClick={save} disabled={!title.trim() || !startAt || busy} className={btn.primary}>{busy && <Loader size={14} />} Add to calendar</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** Class comments under a stream item — open thread, newest at the bottom. */
function Comments({ classId, item, reload }: { classId: string; item: Item; reload: () => void }) {
  const list = item.comments || [];
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const post = async () => {
    setBusy(true);
    try { await api.post(`/api/teacher/classrooms/${classId}/comments`, { kind: item.kind, itemId: item._id, text }); setText(""); setOpen(true); reload(); }
    finally { setBusy(false); }
  };
  const del = async (id: string) => { await api.delete(`/api/teacher/comments/${id}`); reload(); };
  const shown = open ? list : list.slice(-2);
  return (
    <div className="border border-t-0 border-line bg-paper-2 px-4 py-2.5 space-y-2 -mt-px">
      {list.length > 2 && (
        <button onClick={() => setOpen(!open)} className="text-xs text-stone hover:text-rust cursor-pointer">
          {open ? "Hide comments" : `View all ${list.length} comments`}
        </button>
      )}
      {shown.map((c) => (
        <div key={c._id} className="flex items-start gap-2 text-sm group">
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-label shrink-0 ${c.role === "teacher" ? "bg-rust text-white" : "bg-[#6b5ca5]/15 text-[#6b5ca5]"}`}>{(c.name || c.email)[0]?.toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs"><b className="font-medium">{c.name}</b>{c.role === "teacher" && <span className="text-[10px] text-rust ml-1">teacher</span>} <span className="text-stone">· {new Date(c.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></p>
            <p className="whitespace-pre-wrap">{c.text}</p>
          </div>
          <button onClick={() => del(c._id)} className="opacity-0 group-hover:opacity-100 text-stone hover:text-rust cursor-pointer" aria-label="Delete comment"><Trash2 size={12} /></button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim() && !busy) post(); }}
          placeholder="Add class comment…" maxLength={2000} className="flex-1 bg-transparent border-b border-line focus:border-rust outline-none text-sm py-1" />
        <button onClick={post} disabled={!text.trim() || busy} className="text-rust disabled:opacity-30 cursor-pointer" aria-label="Post comment">{busy ? <Loader size={13} /> : <Send size={14} />}</button>
      </div>
    </div>
  );
}
