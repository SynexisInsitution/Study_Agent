"use client";
import DateTimePicker from "@/components/teacher/DateTimePicker";

// Create a viva assignment: pick a doc → topic (section) → settings → classrooms,
// optionally narrowing a classroom to specific linked groups.
// Open with openCreateAssignment({ classId?, fileId? }); links to /teacher/assignments/new are intercepted by TeacherShell.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { X, ClipboardList, FileText, School, UsersRound, Check, ChevronDown, Shuffle, ListChecks, Sparkles, Trash2, Plus, Loader2, RefreshCw } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { classroomApi, btn, input, errMsg, notifyClassroomsChanged, type ClassroomSummary } from "./classrooms";
import Dropdown from "@/components/ui/Dropdown";

export const openCreateAssignment = (detail: { classId?: string; fileId?: string } = {}) =>
  window.dispatchEvent(new CustomEvent("open-create-assignment", { detail }));
export const ASSIGNMENTS_CHANGED = "synexis:assignments-changed";

type Doc = { _id: string; fileName: string; sections: number; classes?: { _id: string; name: string }[] };
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; topics: { title: string }[] };
type Target = { all: boolean; groups: Set<string> }; // per classroom
type ClassInfo = ClassroomSummary & { linked: { _id: string; name: string; memberCount: number }[] };

export default function CreateAssignmentModal() {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [fileId, setFileId] = useState("");
  const [sections, setSections] = useState<Section[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // sections the viva covers (≥1 required)
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(5);
  // Questions: "random" = fresh AI set per student attempt · "fixed" = teacher generates, edits, everyone gets the same set
  type VQ = { topicTitle?: string; parentTopic?: string; question: string; referenceAnswer?: string; keyPoints: string[]; sourceExcerpt?: string };
  const [qMode, setQMode] = useState<"random" | "fixed">("random");
  const [fixedQs, setFixedQs] = useState<VQ[]>([]);
  const [genBusy, setGenBusy] = useState(false);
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
      setOpen(true); setError(""); setTitle(""); setPicked([]); setDueAt(""); setCount(5); setQMode("random"); setFixedQs([]); setDifficulty("medium"); setAnswerTimeSec(90);
      setFileId(d.fileId || ""); setFixedClass(d.classId || ""); setTargets(d.classId ? { [d.classId]: { all: true, groups: new Set() } } : {}); setExpanded("");
      // From a classroom: only docs assigned to that classroom (server filter ?cls=<classId>)
      setDocs(null);
      api.get("/api/teacher/docs", { params: d.classId ? { cls: d.classId, page: 1, limit: 100 } : {} })
        .then((r) => setDocs(r.data.docs || [])).catch(() => setDocs([]));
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
    setSections(null); setPicked([]); setFixedQs([]); // questions belong to the old doc
    // Any parsed section of the doc can be picked for a viva — no classroom section permission needed
    if (fileId) api.get(`/api/teacher/docs/${fileId}/sections`, { params: { page: 1, limit: 100, topics: "1", status: "parsed" } })
      .then((r) => setSections(r.data.sections || [])).catch(() => setSections([]));
  }, [fileId]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, busy]);

  const pickedSecs = (sections || []).filter((s) => picked.includes(s._id));
  const coverTopics = pickedSecs.flatMap((s) => s.topics || []);
  const selectedDoc = useMemo(() => (docs || []).find((d) => d._id === fileId) || null, [docs, fileId]);
  const eligibleClasses = useMemo(() => {
    if (!classes) return null;
    if (!fileId || !selectedDoc?.classes) return classes;
    const allowed = new Set(selectedDoc.classes.map((x) => x._id));
    return classes.filter((c) => allowed.has(c._id));
  }, [classes, fileId, selectedDoc]);
  useEffect(() => {
    if (fixedClass || !fileId || !selectedDoc?.classes) return;
    const allowed = new Set(selectedDoc.classes.map((x) => x._id));
    setTargets((prev) => {
      const next: Record<string, Target> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) {
        if (allowed.has(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [fixedClass, fileId, selectedDoc]);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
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

  const submit = async () => {
    if (dueAt && new Date(dueAt) < new Date()) return setError("The deadline can't be in the past.");
    setBusy(true); setError("");
    try {
      await api.post("/api/evaluation/assignments", {
        fileId, sectionIds: picked, title: title.trim(), count, difficulty, answerTimeSec,
        questionMode: qMode, ...(qMode === "fixed" ? { questions: fixedQs.filter((q) => q.question.trim()) } : {}),
        dueAt: dueAt ? new Date(dueAt).toISOString() : null, groupIds,
      });
      window.dispatchEvent(new Event(ASSIGNMENTS_CHANGED));
      notifyClassroomsChanged();
      setOpen(false);
    } catch (e) { setError(errMsg(e, "Couldn't create the assignment")); } finally { setBusy(false); }
  };

  const label = "block text-xs font-medium text-stone mb-1.5";
  const select = `${input} cursor-pointer`;
  const ready = fileId && picked.length > 0 && groupIds.length && !busy && (qMode === "random" || fixedQs.some((q) => q.question.trim()));
  const generateQs = async () => {
    setGenBusy(true); setError("");
    try {
      const { data } = await api.post("/api/evaluation/assignments/generate-questions", { fileId, sectionIds: picked, count, difficulty });
      setFixedQs(data.questions || []);
    } catch (e) { setError(errMsg(e, "Couldn't generate questions")); }
    finally { setGenBusy(false); }
  };
  const editQ = (i: number, patch: Partial<VQ>) => setFixedQs((p) => p.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[5vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
      <div role="dialog" aria-modal="true" className="card modal-panel w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-[popIn_.18s_ease]">
        <header className="px-6 py-4 border-b border-line flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><ClipboardList size={17} /></span>
          <div className="flex-1">
            <h2 className="font-semibold">Create viva</h2>
            <p className="text-xs text-stone">{fixedClass
              ? <>For <b className="text-char">{classes?.find((c) => c._id === fixedClass)?.name || "this classroom"}</b> · every student in it</>
              : "A spoken viva on a doc's topic, for whole classrooms or specific batches."}</p>
          </div>
          <button onClick={() => !busy && setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer"><X size={16} /></button>
        </header>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* 1. Doc + topic */}
          <section className="grid md:grid-cols-2 gap-4">
            <div className="block">
              <label className="block">
                <span className={label}>Doc *</span>
                {docs === null ? <div className="py-2"><Loader size={18} /></div> : docs.length === 0 && fixedClass ? (
                  <p className="py-2 text-xs text-stone">No doc is assigned to this classroom yet. Assign one from the doc page first.</p>
                ) : (
                  <Dropdown
                    value={fileId}
                    onChange={setFileId}
                    label="Doc"
                    placeholder="Choose a doc…"
                    className="w-full"
                    options={[
                      { value: "", label: "Choose a doc…" },
                      ...docs.map((d) => ({ value: d._id, label: d.fileName })),
                    ]}
                  />
                )}
              </label>
              {fileId && (
                <Link
                  href={`/teacher/docs/${fileId}`}
                  onClick={() => setOpen(false)}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-rust hover:underline"
                >
                  <FileText size={12} /> Manage sections of this book →
                </Link>
              )}
            </div>
            <div className="block">
              <span className={label}>Sections * <span className="normal-case text-stone">{picked.length ? `· ${picked.length} picked` : "· pick one or more"}</span></span>
              {!fileId ? <p className="py-2 text-xs text-stone">Pick a doc first.</p>
                : sections === null ? <div className="py-2"><Loader size={18} /></div>
                : !sections.length ? <p className="py-2 text-xs text-stone">This doc has no parsed sections yet — create &amp; parse them in Manage sections.</p>
                : (
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-line bg-paper divide-y divide-line">
                    {sections.map((s) => (
                      <label key={s._id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-paper-2">
                        <input type="checkbox" checked={picked.includes(s._id)} onChange={() => togglePick(s._id)} />
                        <span className="truncate flex-1">{s.title}</span>
                        <span className="font-label text-[10px] text-stone">pp. {s.pageStart}–{s.pageEnd}</span>
                      </label>
                    ))}
                  </div>
                )}
            </div>
            {coverTopics.length > 0 && (
              <div className="md:col-span-2 flex flex-wrap gap-1.5">
                <span className="text-[11px] text-stone mr-1 self-center">Covers</span>
                {coverTopics.slice(0, 10).map((t, i) => <span key={`${t.title}-${i}`} className="text-[11px] rounded-full bg-paper border border-line px-2 py-0.5">{t.title}</span>)}
                {coverTopics.length > 10 && <span className="text-[11px] text-stone">+{coverTopics.length - 10} more</span>}
              </div>
            )}
          </section>

          {/* 2. Settings */}
          <section className="grid md:grid-cols-2 gap-4">
            <label className="block md:col-span-2">
              <span className={label}>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={`Viva: ${pickedSecs.length ? pickedSecs.map((x) => x.title).slice(0, 2).join(" + ") + (pickedSecs.length > 2 ? ` + ${pickedSecs.length - 2} more` : "") : "pick sections"}`} className={input} />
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
              <input type="range" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[var(--color-rust)] mt-3" />
            </label>
            <div className="block">
              <span className={label}>Time per answer</span>
              <Dropdown
                value={String(answerTimeSec)}
                onChange={(v) => setAnswerTimeSec(Number(v))}
                label="Time per answer"
                className="w-full"
                options={[30, 60, 90, 120, 180, 300].map((t) => ({
                  value: String(t),
                  label: t < 60 ? `${t}s` : `${t / 60} min`,
                }))}
              />
            </div>
            <label className="block">
              <span className={label}>Due date (optional)</span>
              <DateTimePicker value={dueAt} onChange={setDueAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} placeholder="No due date" />
            </label>
          </section>

          {/* Questions: random per student OR one reviewed set */}
          <section className="space-y-3">
            <span className={label}>Questions</span>
            <div className="grid sm:grid-cols-2 gap-2">
              {([
                ["random", Shuffle, "Random for each student", "Fresh AI questions from these sections on every attempt — harder to share answers."],
                ["fixed", ListChecks, "Same set for everyone", "Generate now, edit or add your own, every student gets these."],
              ] as const).map(([v, I, t, sub]) => (
                <button key={v} type="button" onClick={() => setQMode(v)}
                  className={`text-left rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${qMode === v ? "border-rust bg-rust/5" : "border-line hover:border-char/40"}`}>
                  <span className="flex items-center gap-1.5 text-sm font-medium"><I size={14} className={qMode === v ? "text-rust" : "text-stone"} />{t}</span>
                  <span className="block text-[11px] text-stone mt-0.5">{sub}</span>
                </button>
              ))}
            </div>

            {qMode === "fixed" && (
              <div className="rounded-lg border border-line bg-paper p-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={generateQs} disabled={!fileId || !picked.length || genBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2f6f6a] px-3 py-1.5 text-sm text-white hover:opacity-90 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                    {genBusy ? <Loader2 size={14} className="animate-spin" /> : fixedQs.length ? <RefreshCw size={14} /> : <Sparkles size={14} />}
                    {fixedQs.length ? "Regenerate" : "Generate"} {count} question{count === 1 ? "" : "s"}
                  </button>
                  <span className="text-[11px] text-stone">{!picked.length ? "Pick sections first." : fixedQs.length ? "Regenerating replaces the list below." : `From ${picked.length} section${picked.length > 1 ? "s" : ""} · ${difficulty}`}</span>
                </div>
                {fixedQs.length > 0 && (
                  <ol className="space-y-2.5">
                    {fixedQs.map((q, i) => (
                      <li key={i} className="rounded-md border border-line bg-paper-2 p-2.5 space-y-1.5">
                        <div className="flex items-start gap-2">
                          <span className="font-label text-xs text-stone pt-2 w-5 text-right">{i + 1}.</span>
                          <textarea value={q.question} onChange={(e) => editQ(i, { question: e.target.value })} rows={2} maxLength={1000} placeholder="Question…" className={`${input} resize-none flex-1 text-sm`} />
                          <button type="button" onClick={() => setFixedQs((p) => p.filter((_, j) => j !== i))} aria-label="Remove question" className="p-2 rounded text-stone hover:text-rust cursor-pointer"><Trash2 size={14} /></button>
                        </div>
                        <div className="pl-7">
                          <textarea value={q.keyPoints.join("\n")} onChange={(e) => editQ(i, { keyPoints: e.target.value.split("\n") })} rows={2}
                            placeholder="Key points the answer should cover — one per line (used for grading)" className={`${input} resize-none text-xs`} />
                          {q.topicTitle && <p className="text-[10.5px] text-stone mt-1">Tests: {q.topicTitle}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                <button type="button" onClick={() => setFixedQs((p) => [...p, { question: "", keyPoints: [] }])} disabled={fixedQs.length >= 10}
                  className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"><Plus size={12} /> Add your own question</button>
              </div>
            )}
          </section>

          {/* 3. Who — hidden when opened from a classroom or until a doc is selected */}
          {!fixedClass && fileId && <section>
            <span className={label}>Assign to *</span>
            {eligibleClasses === null ? <div className="py-3"><Loader size={18} /></div>
              : !eligibleClasses.length ? (
                <p className="text-sm text-stone">
                  {fileId ? "This doc isn't assigned to any classroom yet. Assign it to a classroom in Docs first." : "No classrooms yet."}
                </p>
              )
              : (
                <ul className="space-y-2">
                  {eligibleClasses.map((c) => {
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
                              {on ? `Whole class · all groups · ${c.memberCount} students` : `${c.memberCount} students`}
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
                              const gOn = on;
                              return (
                                <div key={g._id}
                                  className={`w-full rounded-lg border px-3 py-1.5 text-xs flex items-center gap-2 ${gOn ? "border-[#6b5ca5] text-[#6b5ca5] bg-[#6b5ca5]/5" : "border-line"}`}>
                                  <span className={`w-4 h-4 rounded border flex items-center justify-center ${gOn ? "bg-[#6b5ca5] border-[#6b5ca5] text-white" : "border-line"}`}>{gOn && <Check size={10} />}</span>
                                  <UsersRound size={12} /> <span className="flex-1">{g.name}</span> <span className="font-label text-[10px] text-stone">{g.memberCount}</span>
                                </div>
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
            <FileText size={12} /> {!fileId ? "Pick a doc" : !picked.length ? "Pick at least one section" : `${picked.length} section${picked.length > 1 ? "s" : ""} · ${qMode === "fixed" ? `${fixedQs.filter((q) => q.question.trim()).length} fixed questions` : `${count} random questions`} · ${difficulty}`}{groupIds.length ? ` · ~${reach} students` : ""}
          </span>
          <button onClick={() => setOpen(false)} disabled={busy} className={btn.ghost}>Cancel</button>
          <button onClick={submit} disabled={!ready} className={btn.primary}>{busy && <Loader size={16} />} Create viva</button>
        </footer>
      </div>
    </div>
  );
}
