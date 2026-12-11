"use client";
import DateTimePicker from "@/components/teacher/DateTimePicker";

// Written assignment: questions + optional reference doc; students upload a PDF / Word answer.
// openCreateHomework({ classId? }) — from a classroom the class is fixed and "Assign to" is hidden.

import { useEffect, useMemo, useState } from "react";
import { X, FilePen, Plus, Trash2, School, UsersRound, Check, ChevronDown, Sparkles, PenLine, Loader2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { classroomApi, btn, input, errMsg, type ClassroomSummary } from "./classrooms";
import Dropdown from "@/components/ui/Dropdown";

export const openCreateHomework = (detail: { classId?: string } = {}) =>
  window.dispatchEvent(new CustomEvent("open-create-homework", { detail }));
export const HOMEWORK_CHANGED = "synexis:homework-changed";

type ClassInfo = ClassroomSummary & { linked: { _id: string; name: string; memberCount: number }[] };
type Target = { all: boolean; groups: Set<string> };

export default function CreateHomeworkModal() {
  const [open, setOpen] = useState(false);
  const [fixedClass, setFixedClass] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [questions, setQuestions] = useState<string[]>([""]);
  const [docs, setDocs] = useState<{ _id: string; fileName: string; classes?: { _id: string; name: string }[] }[]>([]);
  const [fileId, setFileId] = useState("");
  const [maxMarks, setMaxMarks] = useState(10);
  const [answerMode, setAnswerMode] = useState<"file" | "per_question">("file"); // one PDF vs answer each question
  const [withQuestions, setWithQuestions] = useState(true); // off = attachment-only assignment (just upload a file)
  const [dueAt, setDueAt] = useState("");
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [targets, setTargets] = useState<Record<string, Target>>({});
  const [expanded, setExpanded] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // ── Questions: "Generate from doc" (AI, from parsed sections) and/or "Write your own" ──
  const [qMode, setQMode] = useState<"generate" | "custom">("generate");
  const [genDoc, setGenDoc] = useState("");
  const [genSections, setGenSections] = useState<{ _id: string; title: string; pageStart: number; pageEnd: number; parseStatus?: string }[] | null>(null);
  const [genPicked, setGenPicked] = useState<Set<string>>(new Set());
  const [genCount, setGenCount] = useState(5);
  const [genDiff, setGenDiff] = useState<"easy" | "medium" | "hard">("medium");
  const [genNote, setGenNote] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  useEffect(() => {
    setGenSections(null); setGenPicked(new Set());
    if (!genDoc) return;
    api.get(`/api/teacher/docs/${genDoc}/sections`, { params: { page: 1, limit: 100, ...(fixedClass ? { classId: fixedClass } : {}) } })
      .then((r) => setGenSections(r.data.sections || [])).catch(() => setGenSections([]));
  }, [genDoc, fixedClass]);
  const generate = async () => {
    setGenBusy(true); setError("");
    try {
      const { data } = await api.post("/api/homework/generate-questions", { fileId: genDoc, sectionIds: [...genPicked], count: genCount, difficulty: genDiff, style: genNote });
      // append to what's already there (drop empty boxes), teacher can edit/remove each
      setQuestions((p) => [...p.filter((x) => x.trim()), ...data.questions]);
      if (!fileId) setFileId(genDoc); // generated from this doc → use it as the reference doc
      setQMode("custom");
    } catch (e) { setError(errMsg(e, "Couldn't generate questions")); }
    finally { setGenBusy(false); }
  };

  useEffect(() => {
    const o = async (e: Event) => {
      const cid = (e as CustomEvent).detail?.classId || "";
      setOpen(true); setFixedClass(cid); setTitle(""); setInstructions(""); setQuestions([""]); setFileId(""); setMaxMarks(10); setAnswerMode("file"); setWithQuestions(true); setDueAt("");
      setTargets({}); setExpanded(""); setError(""); setClasses(null);
      setGenDoc(""); setGenNote(""); setQMode("generate");
      // from a classroom: only docs assigned to that classroom
      api.get("/api/teacher/docs", { params: cid ? { cls: cid, page: 1, limit: 100 } : {} }).then((r) => setDocs(r.data.docs || [])).catch(() => setDocs([]));
      try {
        const [list, groups] = await Promise.all([classroomApi.list(), classroomApi.groups()]);
        const gById = Object.fromEntries(groups.map((g) => [g._id, g]));
        setClasses(await Promise.all(list.map(async (c) => {
          const x = await classroomApi.get(c._id).catch(() => null);
          return { ...c, linked: (x?.linkedGroups || []).map((id) => gById[id]).filter(Boolean).map((g) => ({ _id: g._id, name: g.name, memberCount: g.memberCount })) };
        })));
      } catch { setClasses([]); }
    };
    window.addEventListener("open-create-homework", o);
    return () => window.removeEventListener("open-create-homework", o);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, busy]);

  const activeDocId = (withQuestions && qMode === "generate" ? genDoc : "") || fileId;
  const selectedDoc = useMemo(() => docs.find((d) => d._id === activeDocId) || null, [docs, activeDocId]);
  const eligibleClasses = useMemo(() => {
    if (!classes) return null;
    if (!activeDocId || !selectedDoc?.classes) return classes;
    const allowed = new Set(selectedDoc.classes.map((x) => x._id));
    return classes.filter((c) => allowed.has(c._id));
  }, [classes, activeDocId, selectedDoc]);
  useEffect(() => {
    if (fixedClass || !activeDocId || !selectedDoc?.classes) return;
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
  }, [fixedClass, activeDocId, selectedDoc]);
  const needsDocForAssign = withQuestions && qMode === "generate" && !activeDocId;
  const groupIds = useMemo(() => fixedClass ? [fixedClass] : Object.entries(targets).flatMap(([cid, t]) => (t.all ? [cid] : [...t.groups])), [targets, fixedClass]);
  if (!open) return null;

  const toggleClass = (cid: string) => setTargets((p) => { const n = { ...p }; if (n[cid]) delete n[cid]; else n[cid] = { all: true, groups: new Set() }; return n; });
  const qs = withQuestions ? questions.map((q) => q.trim()).filter(Boolean) : [];
  const mode = withQuestions && qs.length ? answerMode : "file";

  const submit = async () => {
    if (dueAt && new Date(dueAt) < new Date()) return setError("The deadline can't be in the past.");
    setBusy(true); setError("");
    try {
      await api.post("/api/homework", { title: title.trim(), instructions: instructions.trim(), questions: qs.map((text) => ({ text })), answerMode: mode, fileId: fileId || null, maxMarks, dueAt: dueAt ? new Date(dueAt).toISOString() : null, groupIds });
      window.dispatchEvent(new Event(HOMEWORK_CHANGED));
      setOpen(false);
    } catch (e) { setError(errMsg(e, "Couldn't create the assignment")); } finally { setBusy(false); }
  };

  const label = "block text-xs font-medium text-stone mb-1.5";
  const className = classes?.find((c) => c._id === fixedClass)?.name;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[5vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
      <div role="dialog" aria-modal="true" className="card modal-panel w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-[popIn_.18s_ease]">
        <header className="px-6 py-4 border-b border-line flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FilePen size={17} /></span>
          <div className="flex-1">
            <h2 className="font-semibold">Create assignment</h2>
            <p className="text-xs text-stone">{fixedClass ? <>For <b className="text-char">{className || "this classroom"}</b> · </> : null}{mode === "per_question" ? "students write an answer to each question" : "students upload one PDF or Word file"}</p>
          </div>
          <button onClick={() => !busy && setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer"><X size={16} /></button>
        </header>

        <div className="p-6 space-y-5 overflow-y-auto">
          <label className="block"><span className={label}>Title *</span>
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Week 3 problem set" className={input} /></label>
          <label className="block"><span className={label}>Instructions</span>
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} maxLength={5000} placeholder="Show your working. Handwritten scans are fine." className={`${input} resize-none`} /></label>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 cursor-pointer">
            <span>
              <span className="block text-sm font-medium">Include questions</span>
              <span className="block text-[11px] text-stone">{withQuestions ? "Students answer the questions you set." : "No questions — students just upload a PDF / Word file (use Instructions to say what)."}</span>
            </span>
            <button type="button" role="switch" aria-checked={withQuestions} onClick={() => setWithQuestions((v) => !v)}
              className={`relative w-10 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${withQuestions ? "bg-rust" : "bg-line"}`}>
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${withQuestions ? "left-[18px]" : "left-0.5"}`} />
            </button>
          </label>

          {withQuestions && (<>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className={label}>Questions</span>
              <div className="inline-flex rounded-lg border border-line p-0.5 text-xs">
                <button type="button" onClick={() => setQMode("generate")} className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${qMode === "generate" ? "bg-rust text-paper-2" : "text-stone hover:text-char"}`}><Sparkles size={12} /> Generate from doc</button>
                <button type="button" onClick={() => setQMode("custom")} className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${qMode === "custom" ? "bg-rust text-paper-2" : "text-stone hover:text-char"}`}><PenLine size={12} /> Write your own</button>
              </div>
            </div>

            {qMode === "generate" && (
              <div className="mb-4 rounded-lg border border-line bg-paper p-4 space-y-3">
                {!docs.length ? <p className="text-xs text-stone">{fixedClass ? "No doc is assigned to this classroom yet." : "Upload a doc first."}</p> : (
                  <>
                    <div className="block"><span className="block text-xs text-stone mb-1">Doc</span>
                      <Dropdown
                        value={genDoc}
                        onChange={setGenDoc}
                        label="Doc"
                        placeholder="Choose a doc…"
                        className="w-full"
                        options={[
                          { value: "", label: "Choose a doc…" },
                          ...docs.map((d) => ({ value: d._id, label: d.fileName })),
                        ]}
                      />
                    </div>
                    {genDoc && (() => {
                      const parsedSections = (genSections || []).filter((x) => x.parseStatus === "parsed");
                      return (
                      <div>
                        <span className="block text-xs text-stone mb-1">Sections {genPicked.size ? `· ${genPicked.size} picked` : "· all parsed sections if none picked"}</span>
                        {genSections === null ? <Loader2 size={14} className="animate-spin text-stone" /> : !parsedSections.length ? <p className="text-xs text-stone">{fixedClass ? "This classroom has no parsed sections of this doc yet." : "This doc has no parsed sections yet."}</p> : (
                          <div className="max-h-40 overflow-y-auto rounded-md border border-line bg-paper-2 divide-y divide-line">
                            {parsedSections.map((x) => (
                              <label key={x._id} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-paper">
                                <input type="checkbox" checked={genPicked.has(x._id)}
                                  onChange={() => setGenPicked((p) => { const n = new Set(p); if (n.has(x._id)) n.delete(x._id); else n.add(x._id); return n; })} />
                                <span className="truncate flex-1">{x.title}</span>
                                <span className="font-label text-[10px] text-stone">pp. {x.pageStart}–{x.pageEnd}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                      );
                    })()}
                    <div className="grid sm:grid-cols-3 gap-3">
                      <label className="block"><span className="block text-xs text-stone mb-1">How many</span>
                        <input type="number" min={1} max={20} value={genCount} onChange={(e) => setGenCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} className={input} /></label>
                      <div className="block"><span className="block text-xs text-stone mb-1">Difficulty</span>
                        <Dropdown
                          value={genDiff}
                          onChange={(v) => setGenDiff(v as "easy" | "medium" | "hard")}
                          label="Difficulty"
                          className="w-full"
                          options={[
                            { value: "easy", label: "Easy" },
                            { value: "medium", label: "Medium" },
                            { value: "hard", label: "Hard" },
                          ]}
                        />
                      </div>
                      <label className="block"><span className="block text-xs text-stone mb-1">Note (optional)</span>
                        <input value={genNote} onChange={(e) => setGenNote(e.target.value)} maxLength={500} placeholder="e.g. focus on proofs" className={input} /></label>
                    </div>
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={generate} disabled={!genDoc || genBusy || (genSections !== null && !genSections.some((x) => x.parseStatus === "parsed"))}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2f6f6a] px-3 py-2 text-sm text-white hover:opacity-90 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                        {genBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Generate {genCount} question{genCount === 1 ? "" : "s"}
                      </button>
                      <span className="text-[11px] text-stone">Added to the list below — edit or delete any of them.</span>
                    </div>
                  </>
                )}
              </div>
            )}

            <ol className="space-y-2">
              {questions.map((q, i) => (
                <li key={i} className="flex gap-2 items-start">
                  <span className="font-label text-xs text-stone w-6 pt-3 text-right">{i + 1}.</span>
                  <textarea value={q} onChange={(e) => setQuestions((p) => p.map((x, j) => (j === i ? e.target.value : x)))} rows={2} maxLength={2000} placeholder="Type a question…" className={`${input} resize-none flex-1`} />
                  {questions.length > 1 && <button type="button" onClick={() => setQuestions((p) => p.filter((_, j) => j !== i))} aria-label="Remove question" className="p-2 mt-1 rounded-lg text-stone hover:text-rust hover:bg-paper cursor-pointer"><Trash2 size={14} /></button>}
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => setQuestions((p) => [...p, ""])} className="mt-2 ml-8 text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer"><Plus size={12} /> Add question</button>
          </div>

          <div>
            <span className={label}>How students answer</span>
            <div className="grid sm:grid-cols-2 gap-2">
              {([
                ["file", "One PDF / Word file", "Students upload a single file with all their answers."],
                ["per_question", "Answer each question", "Students write a separate answer for every question."],
              ] as const).map(([v, t, sub]) => {
                const off = v === "per_question" && !qs.length;
                return (
                  <button key={v} type="button" disabled={off} onClick={() => setAnswerMode(v)} title={off ? "Add questions first" : ""}
                    className={`text-left rounded-lg border px-3 py-2.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${answerMode === v ? "border-rust bg-rust/5" : "border-line hover:border-char/40"}`}>
                    <span className="block text-sm font-medium">{t}</span>
                    <span className="block text-[11px] text-stone mt-0.5">{sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          </>)}

          <div className="grid md:grid-cols-3 gap-4">
            <div className="block"><span className={label}>Reference doc (optional)</span>
              <Dropdown
                value={fileId}
                onChange={setFileId}
                label="Reference doc"
                className="w-full"
                options={[
                  { value: "", label: "None" },
                  ...docs.map((d) => ({ value: d._id, label: d.fileName })),
                ]}
              />
            </div>
            <label className="block"><span className={label}>Max marks</span>
              <input type="number" min={1} max={1000} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value) || 1)} className={input} /></label>
            <label className="block"><span className={label}>Due date</span>
              <DateTimePicker value={dueAt} onChange={setDueAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} placeholder="No due date" /></label>
          </div>

          {!fixedClass && !needsDocForAssign && (
            <div>
              <span className={label}>Assign to *</span>
              {eligibleClasses === null ? <Loader size={18} /> : !eligibleClasses.length ? (
                <p className="text-sm text-stone">
                  {activeDocId ? "This doc isn't assigned to any classroom yet. Assign it to a classroom in Docs first." : "No classrooms yet."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {eligibleClasses.map((c) => {
                    const t = targets[c._id]; const on = !!t; const ex = expanded === c._id;
                    return (
                      <li key={c._id} className={`rounded-xl border ${on ? "border-rust/60 bg-rust/[0.03]" : "border-line"}`}>
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <button type="button" onClick={() => toggleClass(c._id)} className={`w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer ${on ? "bg-rust border-rust text-white" : "border-line"}`}>{on && <Check size={12} />}</button>
                          <School size={14} className="text-[#2f6f6a]" />
                          <span className="flex-1 min-w-0">
                            <span className="block truncate text-sm font-medium">{c.name}</span>
                            <span className="block text-[11px] text-stone">{on ? `Whole class · all groups · ${c.memberCount} students` : `${c.memberCount} students`}</span>
                          </span>
                          {c.linked.length > 0 && <button type="button" onClick={() => setExpanded(ex ? "" : c._id)} className="text-xs text-stone hover:text-rust inline-flex items-center gap-1 cursor-pointer">Groups ({c.linked.length}) <ChevronDown size={12} className={ex ? "rotate-180" : ""} /></button>}
                        </div>
                        {ex && (
                          <div className="px-3 pb-3 pl-11 space-y-1.5">
                            {c.linked.map((g) => {
                              const gOn = on;
                              return (
                                <div key={g._id} className={`w-full rounded-lg border px-3 py-1.5 text-xs flex items-center gap-2 ${gOn ? "border-[#6b5ca5] text-[#6b5ca5] bg-[#6b5ca5]/5" : "border-line"}`}>
                                  <span className={`w-4 h-4 rounded border flex items-center justify-center ${gOn ? "bg-[#6b5ca5] border-[#6b5ca5] text-white" : "border-line"}`}>{gOn && <Check size={10} />}</span>
                                  <UsersRound size={12} /> <span className="flex-1">{g.name}</span><span className="font-label text-[10px] text-stone">{g.memberCount}</span>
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
            </div>
          )}
          {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-3 py-2 text-sm">{error}</p>}
        </div>

        <footer className="px-6 py-4 border-t border-line bg-paper/60 flex items-center gap-2">
          <span className="text-xs text-stone mr-auto">{withQuestions ? `${qs.length} question${qs.length === 1 ? "" : "s"} · ${mode === "per_question" ? "answer each" : "one file"}` : "File upload only"} · {maxMarks} marks</span>
          <button onClick={() => setOpen(false)} disabled={busy} className={btn.ghost}>Cancel</button>
          <button onClick={submit} disabled={!title.trim() || (withQuestions && !qs.length) || !groupIds.length || busy} className={btn.primary}>{busy && <Loader size={16} />} Create assignment</button>
        </footer>
      </div>
    </div>
  );
}
