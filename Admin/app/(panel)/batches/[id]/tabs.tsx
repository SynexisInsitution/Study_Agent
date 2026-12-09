"use client";

import { useState } from "react";
import Link from "next/link";
import { Pin, PinOff, Trash2, Megaphone, TrendingUp, Users, Activity, Award, Plus, Pencil, BookOpen } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useGet, type Batch, type Subject, type Teacher } from "@/lib/admin";
import { Card, Button, Input, Textarea, Spinner, ErrorNote, Empty, Badge, Stat, Select, Field, Modal } from "@/components/ui";

/* ───────────── Performance (viva results) ───────────── */

type Perf = {
  summary: { students: number; attempted: number; vivas: number; avg: number | null; bands: Record<string, number> };
  students: { email: string; name: string; vivas: number; avg: number | null; best: number | null; last: number | null; lastAt: string | null; weakTopics: string[] }[];
  recent: { _id: string; email: string; name: string; doc: string; pct: number; completedAt: string }[];
};

const tone = (p: number | null) => (p == null ? "text-stone" : p >= 85 ? "text-green-700" : p >= 70 ? "text-char" : p >= 50 ? "text-amber-700" : "text-red-700");

export function PerformanceTab({ batchId }: { batchId: string }) {
  const { data, loading, error } = useGet<Perf>(`/api/admin/batches/${batchId}/performance`);
  const [sort, setSort] = useState<"avg" | "name" | "vivas">("avg");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const s = data.summary;
  const maxBand = Math.max(1, ...Object.values(s.bands));
  const rows = [...data.students].sort((a, b) =>
    sort === "name" ? (a.name || a.email).localeCompare(b.name || b.email) : sort === "vivas" ? b.vivas - a.vivas : (b.avg ?? -1) - (a.avg ?? -1));

  const tiles = [
    { label: "Class average", value: s.avg == null ? "—" : `${s.avg}%`, icon: TrendingUp },
    { label: "Students attempted", value: `${s.attempted} / ${s.students}`, icon: Users },
    { label: "Vivas completed", value: s.vivas, icon: Activity },
    { label: "Top score", value: rows[0]?.avg != null ? `${rows[0].avg}%` : "—", icon: Award },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(({ label, value, icon: I }) => (
          <Stat key={label} label={label} value={value} icon={I} />
        ))}
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-4">
        <Card>
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <h3 className="font-label font-semibold">Results by student</h3>
            <div className="flex border border-line text-xs">
              {(["avg", "vivas", "name"] as const).map((k) => (
                <button key={k} onClick={() => setSort(k)} className={`px-2.5 py-1.5 ${sort === k ? "bg-brand/10 text-brand" : "text-stone"}`}>{k === "avg" ? "Score" : k === "vivas" ? "Vivas" : "Name"}</button>
              ))}
            </div>
          </div>
          {!rows.length ? <Empty>No students in this class yet.</Empty> : (
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-paper-2">
                  <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line text-left">
                    <th className="px-5 py-2.5 font-medium">Student</th>
                    <th className="px-3 py-2.5 font-medium text-right">Vivas</th>
                    <th className="px-3 py-2.5 font-medium text-right">Avg</th>
                    <th className="px-3 py-2.5 font-medium text-right">Best</th>
                    <th className="px-5 py-2.5 font-medium">Weak topics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.email} className="hover:bg-paper/50">
                      <td className="px-5 py-2.5"><Link href={`/students/${encodeURIComponent(r.email)}`} className="font-medium hover:text-brand">{r.name || r.email.split("@")[0]}</Link><p className="text-xs text-stone">{r.email}</p></td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.vivas || <span className="text-stone">0</span>}</td>
                      <td className={`px-3 py-2.5 text-right tabular-nums font-medium ${tone(r.avg)}`}>{r.avg == null ? "—" : `${r.avg}%`}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-stone">{r.best == null ? "—" : `${r.best}%`}</td>
                      <td className="px-5 py-2.5"><div className="flex flex-wrap gap-1">{r.weakTopics.map((t) => <Badge key={t} tone="warn">{t}</Badge>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="font-label font-semibold mb-4">Score distribution</h3>
            <div className="space-y-3">
              {Object.entries(s.bands).map(([band, n]) => (
                <div key={band}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-stone">{band}%</span><span className="tabular-nums">{n}</span></div>
                  <div className="h-2 bg-line"><div className="h-full bg-brand" style={{ width: `${(n / maxBand) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <h3 className="font-label font-semibold px-5 py-4 border-b border-line">Recent vivas</h3>
            {!data.recent.length ? <p className="text-sm text-stone px-5 py-4">No vivas completed yet.</p> : (
              <ul className="divide-y divide-line">
                {data.recent.map((v) => (
                  <li key={v._id} className="px-5 py-2.5 text-sm flex items-center justify-between gap-2">
                    <span className="min-w-0"><span className="font-medium block truncate">{v.name || v.email.split("@")[0]}</span><span className="text-xs text-stone truncate block">{v.doc}</span></span>
                    <span className={`tabular-nums font-medium ${tone(v.pct)}`}>{v.pct}%</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Stream (announcements only) ───────────── */

type Ann = { _id: string; authorName: string; title: string; text: string; pinned: boolean; createdAt: string };

export function StreamTab({ batchId }: { batchId: string }) {
  const { data, loading, error, reload } = useGet<{ announcements: Ann[]; canPost: boolean }>(`/api/admin/batches/${batchId}/announcements`);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const post = async () => {
    setBusy(true); setErr(null);
    try { await api.post(`/api/admin/batches/${batchId}/announcements`, { title, text, pinned: pin }); setTitle(""); setText(""); setPin(false); reload(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const act = (fn: () => Promise<unknown>) => fn().then(reload).catch((e) => setErr(errMsg(e)));

  if (loading) return <Spinner />;
  const items = data?.announcements || [];

  return (
    <div className="max-w-3xl space-y-4">
      <ErrorNote>{err || error}</ErrorNote>
      {data?.canPost && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Megaphone className="size-4 text-brand" /> New announcement</div>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share an update with every student in this class…" className="font-sans" />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm text-stone"><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} className="accent-[var(--color-brand)]" /> Pin to top</label>
            <Button onClick={post} loading={busy} disabled={!text.trim()}>Post</Button>
          </div>
        </Card>
      )}

      {!items.length ? <Card><Empty><Megaphone className="size-6 mx-auto mb-2 text-stone" />No announcements yet.</Empty></Card> :
        items.map((a) => (
          <Card key={a._id} className={`p-5 ${a.pinned ? "border-brand/40" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center">{(a.authorName || "?")[0]}</span>
                <div>
                  <p className="text-sm font-medium">{a.authorName}</p>
                  <p className="text-xs text-stone">{new Date(a.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
                </div>
                {a.pinned && <Badge tone="brand">Pinned</Badge>}
              </div>
              {data?.canPost && (
                <div className="flex gap-2 text-stone">
                  <button title={a.pinned ? "Unpin" : "Pin"} onClick={() => act(() => api.patch(`/api/admin/batches/${batchId}/announcements/${a._id}`, { pinned: !a.pinned }))} className="hover:text-char">
                    {a.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                  </button>
                  <button title="Delete" onClick={() => confirm("Delete this announcement?") && act(() => api.delete(`/api/admin/batches/${batchId}/announcements/${a._id}`))} className="hover:text-red-700">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )}
            </div>
            {a.title && <h4 className="font-semibold mt-4">{a.title}</h4>}
            <p className={`text-sm whitespace-pre-wrap ${a.title ? "mt-1" : "mt-4"}`}>{a.text}</p>
          </Card>
        ))}
    </div>
  );
}

/* ───────────── Teachers & subjects ───────────── */

const blank = (teacherId = ""): Subject => ({ teacherId, subject: "", subjectCode: "", credits: null, hoursPerWeek: null, startDate: null, endDate: null });
const d10 = (v: string | null) => (v ? String(v).slice(0, 10) : "");
const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
const weeks = (a: string | null, b: string | null) => (a && b ? Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 6048e5)) : null);

export function TeachersTab({ b, teachers: listed, pickable, full, patch }: {
  b: Batch; teachers: Teacher[]; pickable?: Teacher[]; full: boolean; patch: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  // Suggested by Claude: names come from both lists; the course-teacher dropdown offers only teachers this user may assign
  const teachers = [...listed, ...(pickable || []).filter((p) => !listed.some((t) => t.userId === p.userId))];
  const options = pickable || listed;
  const subjects = b.subjects || [];
  const [edit, setEdit] = useState<{ i: number | null; row: Subject } | null>(null);
  const [delIdx, setDelIdx] = useState<number | null>(null);
  // Suggested by Claude: send _id back so the backend keeps each course (and its classroom) intact
  const strip = (r: Subject): Subject => ({ ...(r._id ? { _id: r._id } : {}), teacherId: r.teacherId || "", subject: r.subject, subjectCode: r.subjectCode, credits: r.credits, hoursPerWeek: r.hoursPerWeek, startDate: r.startDate, endDate: r.endDate });

  const save = async () => {
    if (!edit) return;
    const next = subjects.map(strip);
    if (edit.i == null) next.push(edit.row); else next[edit.i] = edit.row;
    if (await patch({ subjects: next })) setEdit(null);
  };
  const confirmRemove = async () => {
    if (delIdx === null) return;
    if (await patch({ subjects: subjects.filter((_, j) => j !== delIdx).map(strip) })) setDelIdx(null);
  };
  const changeTeacher = (i: number, teacherId: string) => {
    const next = subjects.map(strip);
    next[i] = { ...next[i], teacherId };
    patch({ subjects: next });
  };
  const totalCredits = subjects.reduce((n, s) => n + (s.credits || 0), 0);
  const r = edit?.row;
  const set = (p: Partial<Subject>) => edit && setEdit({ ...edit, row: { ...edit.row, ...p } });

  return (
    <div>
      <Card>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div>
            <h2 className="font-label font-semibold flex items-center gap-2"><BookOpen className="size-4 text-brand" /> Courses</h2>
            <p className="text-xs text-stone mt-0.5">{subjects.length} {subjects.length === 1 ? "course" : "courses"} · {totalCredits} credits</p>
          </div>
          {full && <Button onClick={() => setEdit({ i: null, row: blank("") })}><Plus className="size-4" /> Add course</Button>}
        </div>
        {!subjects.length ? <Empty>No courses yet. Add a course and optionally assign a teacher, credits, and duration.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-stone border-b border-line bg-paper/60">
                <th className="px-5 py-2.5 font-medium">Course</th><th className="px-3 py-2.5 font-medium w-56">Teacher</th>
                <th className="px-3 py-2.5 font-medium">Credits</th><th className="px-3 py-2.5 font-medium">Hours/wk</th>
                <th className="px-3 py-2.5 font-medium">Duration</th>{full && <th className="w-20" />}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {subjects.map((s, i) => (
                  <tr key={s._id || i} className="hover:bg-paper/50">
                    <td className="px-5 py-3">
                      {s._id ? (
                        <Link href={`/batches/${b._id}/courses/${s._id}`} className="font-medium hover:text-brand hover:underline">{s.subject}</Link>
                      ) : (
                        <span className="font-medium">{s.subject}</span>
                      )}
                      {s.subjectCode && <p className="text-xs text-stone">{s.subjectCode}</p>}
                    </td>
                    <td className="px-3 py-3">
                      {full ? (
                        <div className="flex items-center gap-1.5">
                          <Select value={s.teacherId || ""} onChange={(e) => changeTeacher(i, e.target.value)} className="py-1 text-xs">
                            <option value="">Not assigned</option>
                            {options.map((t) => <option key={t.userId} value={t.userId}>{t.name || t.email}</option>)}
                          </Select>
                          {s.teacherId && b.advisorId === s.teacherId && <Badge tone="brand">Advisor</Badge>}
                        </div>
                      ) : s.teacherId ? (
                        <Link href={`/teachers/${s.teacherId}`} className="text-brand hover:underline font-medium">
                          {teachers.find((x) => x.userId === s.teacherId)?.name || teachers.find((x) => x.userId === s.teacherId)?.email || "Teacher"}
                        </Link>
                      ) : (
                        <span className="text-xs text-stone">Not assigned</span>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{s.credits ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{s.hoursPerWeek ?? "—"}</td>
                    <td className="px-3 py-3 text-xs">{s.startDate || s.endDate ? <>{fmt(s.startDate) || "?"} – {fmt(s.endDate) || "?"}{weeks(s.startDate, s.endDate) && <span className="text-stone"> · {weeks(s.startDate, s.endDate)} wk</span>}</> : <span className="text-stone">—</span>}</td>
                    {full && <td className="px-3 py-3 text-right whitespace-nowrap">
                      <button onClick={() => setEdit({ i, row: strip(s) })} className="p-1.5 text-stone hover:text-brand cursor-pointer" aria-label="Edit"><Pencil className="size-4" /></button>
                      <button onClick={() => setDelIdx(i)} className="p-1.5 text-stone hover:text-red-700 cursor-pointer" aria-label="Remove"><Trash2 className="size-4" /></button>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.i == null ? "Add course" : "Edit course"}>
        {r && (() => {
          const badDates = Boolean(r.startDate && r.endDate && new Date(r.endDate) < new Date(r.startDate));
          const wk = !badDates ? weeks(r.startDate, r.endDate) : null;
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2"><Field label="Course"><Input value={r.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="Data Structures" autoFocus /></Field></div>
                <Field label="Code"><Input value={r.subjectCode} onChange={(e) => set({ subjectCode: e.target.value })} placeholder="CS201" /></Field>
              </div>
              <Field label="Teacher"><Select value={r.teacherId || ""} onChange={(e) => set({ teacherId: e.target.value })}>
                <option value="">Not assigned</option>
                {options.map((t) => <option key={t.userId} value={t.userId}>{t.name || t.email}</option>)}
              </Select></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Credits"><Input type="number" min={0} step={0.5} value={r.credits ?? ""} onChange={(e) => set({ credits: e.target.value === "" ? null : +e.target.value })} /></Field>
                <Field label="Hours per week"><Input type="number" min={0} value={r.hoursPerWeek ?? ""} onChange={(e) => set({ hoursPerWeek: e.target.value === "" ? null : +e.target.value })} /></Field>
                <Field label="Start date"><Input type="date" max={d10(r.endDate) || undefined} value={d10(r.startDate)} onChange={(e) => set({ startDate: e.target.value || null })} /></Field>
                <Field label="End date"><Input type="date" min={d10(r.startDate) || undefined} value={d10(r.endDate)} onChange={(e) => set({ endDate: e.target.value || null })} /></Field>
              </div>
              {badDates && <p className="text-xs text-red-700 font-medium">End date cannot be earlier than start date.</p>}
              {wk && <p className="text-xs text-stone">Duration: {wk} {wk === 1 ? "week" : "weeks"}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                <Button onClick={save} disabled={!r.subject.trim() || badDates}>Save</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={delIdx !== null} onClose={() => setDelIdx(null)} title="Remove course">
        <div className="space-y-4">
          <p className="text-sm text-stone">
            Remove <span className="font-medium text-char">{delIdx !== null ? subjects[delIdx]?.subject : ""}</span> from this class?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDelIdx(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmRemove}>Remove</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
