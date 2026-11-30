"use client";

// Create a viva assignment: pick a doc → topic (section) → settings → classrooms,
// optionally narrowing a classroom to specific linked groups.
// Open with openCreateAssignment({ classId?, fileId? }); links to /teacher/assignments/new are intercepted by TeacherShell.

import { useEffect, useMemo, useState } from "react";
import { X, ClipboardList, FileText, School, UsersRound, Check, ChevronDown } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { classroomApi, btn, input, errMsg, notifyClassroomsChanged, type ClassroomSummary } from "./classrooms";

export const openCreateAssignment = (detail: { classId?: string; fileId?: string } = {}) =>
  window.dispatchEvent(new CustomEvent("open-create-assignment", { detail }));
export const ASSIGNMENTS_CHANGED = "synexis:assignments-changed";

type Doc = { _id: string; fileName: string; sections: number };
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; topics: { title: string }[] };
type Target = { all: boolean; groups: Set<string> }; // per classroom
type ClassInfo = ClassroomSummary & { linked: { _id: string; name: string; memberCount: number }[] };

export default function CreateAssignmentModal() {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [fileId, setFileId] = useState("");
  const [sections, setSections] = useState<Section[] | null>(null);
  const [sectionId, setSectionId] = useState("");
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [answerTimeSec, setAnswerTimeSec] = useState(90);
  const [dueAt, setDueAt] = useState("");
  const [targets, setTargets] = useState<Record<string, Target>>({});
  const [expanded, setExpanded] = useState<string>("");
  const [fixedClass, setFixedClass] = useState(""); // opened from a classroom: target is that class
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const o = async (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      setOpen(true); setError(""); setTitle(""); setSectionId(""); setDueAt(""); setCount(5); setDifficulty("medium"); setAnswerTimeSec(90);
      setFileId(d.fileId || ""); setFixedClass(d.classId || ""); setTargets(d.classId ? { [d.classId]: { all: true, groups: new Set() } } : {}); setExpanded("");
      api.get("/api/teacher/docs").then((r) => setDocs(r.data.docs || [])).catch(() => setDocs([]));
      try {
        const [list, groups] = await Promise.all([classroomApi.list(), classroomApi.groups()]);
        const gById = Object.fromEntries(groups.map((g) => [g._id, g]));
        const full = await Promise.all(list.map(async (c) => {
          const x = await classroomApi.get(c._id).catch(() => null);
          return { ...c, linked: (x?.linkedGroups || []).map((id) => gById[id]).filter(Boolean).map((g) => ({ _id: g._id, name: g.name, memberCount: g.memberCount })) };
        }));
        setClasses(full);
      } catch { setClasses([]); }
    };
    window.addEventListener("open-create-assignment", o);
    return () => window.removeEventListener("open-create-assignment", o);
  }, []);
  useEffect(() => {
    setSections(null); setSectionId("");
    if (fileId) api.get(`/api/teacher/docs/${fileId}`).then((r) => setSections(r.data.sections || [])).catch(() => setSections([]));
  }, [fileId]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, busy]);

  const section = sections?.find((s) => s._id === sectionId);
  const groupIds = useMemo(() => fixedClass ? [fixedClass] : Object.entries(targets).flatMap(([cid, t]) => (t.all ? [cid] : [...t.groups])), [targets, fixedClass]);
  const reach = useMemo(() => {
    if (!classes) return 0;
    if (fixedClass) return classes.find((c) => c._id === fixedClass)?.memberCount || 0;
    return Object.entries(targets).reduce((n, [cid, t]) => {
      const c = classes.find((x) => x._id === cid);
      if (!c) return n;
      return n + (t.all ? c.memberCount : c.linked.filter((g) => t.groups.has(g._id)).reduce((a, g) => a + g.memberCount, 0));
    }, 0);
  }, [targets, classes, fixedClass]);

  if (!open) return null;

  const toggleClass = (cid: string) => setTargets((p) => { const n = { ...p }; if (n[cid]) delete n[cid]; else n[cid] = { all: true, groups: new Set() }; return n; });
  // Class ticked = every group in it. Unticking a group narrows to the rest; ticking them all goes back to the whole class.
  const toggleGroup = (cid: string, gid: string) => setTargets((p) => {
    const linked = classes?.find((c) => c._id === cid)?.linked.map((g) => g._id) || [];
    const t = p[cid];
    const g = new Set(t?.all ? linked : t?.groups || []);
    if (g.has(gid)) g.delete(gid); else g.add(gid);
    const n = { ...p };
    if (!g.size) delete n[cid];
    else n[cid] = g.size === linked.length ? { all: true, groups: new Set() } : { all: false, groups: g };
    return n;
  });

  const submit = async () => {
    if (dueAt && new Date(dueAt) < new Date()) return setError("The deadline can't be in the past.");
    setBusy(true); setError("");
    try {
      await api.post("/api/evaluation/assignments", {
        fileId, sectionId: sectionId || null, title: title.trim(), count, difficulty, answerTimeSec,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null, groupIds,
      });
      window.dispatchEvent(new Event(ASSIGNMENTS_CHANGED));
      notifyClassroomsChanged();
      setOpen(false);
    } catch (e) { setError(errMsg(e, "Couldn't create the assignment")); } finally { setBusy(false); }
  };

  const label = "block text-xs font-medium text-stone mb-1.5";
  const select = `${input} cursor-pointer`;
  const ready = fileId && groupIds.length && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[5vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
      <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-[popIn_.18s_ease]">
        <header className="px-6 py-4 border-b border-line flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><ClipboardList size={17} /></span>
          <div className="flex-1">
            <h2 className="font-semibold">Create viva</h2>
            <p className="text-xs text-stone">{fixedClass
              ? <>For <b className="text-char">{classes?.find((c) => c._id === fixedClass)?.name || "this classroom"}</b> · every student in it</>
              : "A spoken viva on a doc's topic, for whole classrooms or specific groups."}</p>
          </div>
          <button onClick={() => !busy && setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer"><X size={16} /></button>
        </header>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* 1. Doc + topic */}
          <section className="grid md:grid-cols-2 gap-4">
            <label className="block">
              <span className={label}>Doc *</span>
              {docs === null ? <div className="py-2"><Loader size={18} /></div> : (
                <select value={fileId} onChange={(e) => setFileId(e.target.value)} className={select}>
                  <option value="">Choose a doc…</option>
                  {docs.map((d) => <option key={d._id} value={d._id}>{d.fileName}</option>)}
                </select>
              )}
            </label>
            <label className="block">
              <span className={label}>Topic</span>
              <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!fileId || sections === null} className={`${select} disabled:opacity-50`}>
                <option value="">Whole doc</option>
                {(sections || []).map((s) => <option key={s._id} value={s._id}>{s.title} · pp. {s.pageStart}–{s.pageEnd}</option>)}
              </select>
            </label>
            {section && section.topics?.length > 0 && (
              <div className="md:col-span-2 flex flex-wrap gap-1.5">
                <span className="text-[11px] text-stone mr-1 self-center">Covers</span>
                {section.topics.slice(0, 10).map((t) => <span key={t.title} className="text-[11px] rounded-full bg-paper border border-line px-2 py-0.5">{t.title}</span>)}
                {section.topics.length > 10 && <span className="text-[11px] text-stone">+{section.topics.length - 10} more</span>}
              </div>
            )}
          </section>

          {/* 2. Settings */}
          <section className="grid md:grid-cols-2 gap-4">
            <label className="block md:col-span-2">
              <span className={label}>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={`Viva: ${section?.title || "Whole doc"}`} className={input} />
            </label>
            <div>
              <span className={label}>Difficulty</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["easy", "medium", "hard"] as const).map((d) => (
                  <button key={d} type="button" onClick={() => setDifficulty(d)}
                    className={`font-label text-xs rounded-lg border py-2.5 capitalize cursor-pointer ${difficulty === d ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust"}`}>{d}</button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={label}>Questions · {count}</span>
              <input type="range" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[#c4622d] mt-3" />
            </label>
            <label className="block">
              <span className={label}>Time per answer</span>
              <select value={answerTimeSec} onChange={(e) => setAnswerTimeSec(Number(e.target.value))} className={select}>
                {[30, 60, 90, 120, 180, 300].map((t) => <option key={t} value={t}>{t < 60 ? `${t}s` : `${t / 60} min`}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={label}>Due date (optional)</span>
              <input type="datetime-local" min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch {} }} value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={input} />
            </label>
          </section>

          {/* 3. Who — hidden when opened from a classroom */}
          {!fixedClass && <section>
            <span className={label}>Assign to *</span>
            {classes === null ? <div className="py-3"><Loader size={18} /></div>
              : !classes.length ? <p className="text-sm text-stone">No classrooms yet.</p>
              : (
                <ul className="space-y-2">
                  {classes.map((c) => {
                    const t = targets[c._id];
                    const on = !!t;
                    const open = expanded === c._id;
                    return (
                      <li key={c._id} className={`rounded-xl border transition-colors ${on ? "border-rust/60 bg-rust/[0.03]" : "border-line"}`}>
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <button type="button" onClick={() => toggleClass(c._id)} className={`w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer ${on ? "bg-rust border-rust text-white" : "border-line"}`}>{on && <Check size={12} />}</button>
                          <School size={14} className="text-[#2f6f6a]" />
                          <span className="flex-1 min-w-0">
                            <span className="block truncate text-sm font-medium">{c.name}</span>
                            <span className="block text-[11px] text-stone">
                              {!on ? `${c.memberCount} students` : t.all ? `Whole class · ${c.memberCount} students` : `${t.groups.size} group${t.groups.size === 1 ? "" : "s"}: ${c.linked.filter((g) => t.groups.has(g._id)).map((g) => g.name).join(", ") || "none picked"}`}
                            </span>
                          </span>
                          {c.linked.length > 0 && (
                            <button type="button" onClick={() => setExpanded(open ? "" : c._id)} className="text-xs text-stone hover:text-rust inline-flex items-center gap-1 cursor-pointer">
                              Groups ({c.linked.length}) <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
                            </button>
                          )}
                        </div>
                        {open && (
                          <div className="px-3 pb-3 pl-11 space-y-1.5">
                            {c.linked.map((g) => {
                              const gOn = !!t && (t.all || t.groups.has(g._id));
                              return (
                                <button key={g._id} type="button" onClick={() => toggleGroup(c._id, g._id)}
                                  className={`w-full text-left rounded-lg border px-3 py-1.5 text-xs flex items-center gap-2 cursor-pointer ${gOn ? "border-[#6b5ca5] text-[#6b5ca5] bg-[#6b5ca5]/5" : "border-line hover:border-[#6b5ca5]/50"}`}>
                                  <span className={`w-4 h-4 rounded border flex items-center justify-center ${gOn ? "bg-[#6b5ca5] border-[#6b5ca5] text-white" : "border-line"}`}>{gOn && <Check size={10} />}</span>
                                  <UsersRound size={12} /> <span className="flex-1">{g.name}</span> <span className="font-label text-[10px] text-stone">{g.memberCount}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
          </section>}
          {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-3 py-2 text-sm">{error}</p>}
        </div>

        <footer className="px-6 py-4 border-t border-line bg-paper/60 flex items-center gap-2">
          <span className="text-xs text-stone mr-auto inline-flex items-center gap-1.5">
            <FileText size={12} /> {fileId ? `${count} questions · ${difficulty}` : "Pick a doc"}{groupIds.length ? ` · ~${reach} students` : ""}
          </span>
          <button onClick={() => setOpen(false)} disabled={busy} className={btn.ghost}>Cancel</button>
          <button onClick={submit} disabled={!ready} className={btn.primary}>{busy && <Loader size={16} />} Create viva</button>
        </footer>
      </div>
    </div>
  );
}
