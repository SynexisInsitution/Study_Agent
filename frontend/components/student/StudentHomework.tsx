"use client";

// Student side of written assignments: read the questions, upload a PDF / Word answer.

import { useCallback, useEffect, useRef, useState } from "react";
import { FilePen, Upload, CheckCircle2, ChevronDown, FileText } from "lucide-react";
import api from "@/lib/axios/api";
import { LoadMore, appendPage, type PageMeta } from "@/components/ui/Pager";
import { Loader } from "@/components/brand/Logo";

type HW = {
  _id: string; title: string; instructions: string; questions: string[]; answerMode?: "file" | "per_question"; announcements?: { text: string; at: string }[]; maxMarks: number; dueAt: string | null; createdAt?: string; teacher: string; classroom?: string; classroomId?: string;
  submission: { _id: string; fileName: string; submittedAt: string; marks: number | null; feedback: string; answers?: { qIndex: number; text: string; fileName: string; hasFile: boolean }[] } | null;
};

/** "Answer each question" mode: a text box + optional PDF/Word per question, saved together. */
export function PerQuestionAnswers({ h, onSaved }: { h: HW; onSaved: () => void }) {
  const saved = new Map((h.submission?.answers || []).map((a) => [a.qIndex, a]));
  const [texts, setTexts] = useState<Record<number, string>>(() => Object.fromEntries(h.questions.map((_, i) => [i, saved.get(i)?.text || ""])));
  const [files, setFiles] = useState<Record<number, File | null>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const locked = h.submission?.marks != null;
  const missing = h.questions.map((_, i) => i).filter((i) => !(texts[i] || "").trim());
  const save = async () => {
    if (missing.length) return setMsg(`Answer every question — ${missing.map((i) => `Q${i + 1}`).join(", ")} ${missing.length === 1 ? "is" : "are"} empty.`);
    const fd = new FormData();
    fd.append("answers", JSON.stringify(h.questions.map((_, i) => ({ qIndex: i, text: texts[i] || "" }))));
    Object.entries(files).forEach(([i, f]) => f && fd.append(`file_${i}`, f));
    setBusy(true); setMsg("");
    try {
      const { data } = await api.post(`/api/homework/${h._id}/submit`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      setFiles({}); setMsg(`Saved · ${data.answered}/${data.of} answered`); onSaved();
    } catch (e: unknown) { setMsg((e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Couldn't save"); }
    finally { setBusy(false); }
  };
  const download = async (i: number) => {
    if (!h.submission) return;
    const { data } = await api.get(`/api/homework/submissions/${h.submission._id}/download`, { params: { q: i } });
    window.open(data.url, "_blank");
  };
  return (
    <div className="space-y-3">
      {h.questions.map((q, i) => {
        const prev = saved.get(i);
        return (
          <div key={i} className="rounded-lg border border-line bg-paper p-3 space-y-2">
            <p className="whitespace-pre-wrap"><span className="font-label text-xs text-stone mr-1.5">Q{i + 1}.</span>{q}</p>
            <textarea value={texts[i] || ""} onChange={(e) => setTexts((t) => ({ ...t, [i]: e.target.value }))} disabled={locked} rows={3} maxLength={10000}
              placeholder="Type your answer…" className="w-full rounded-md border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust resize-y disabled:opacity-60" />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {prev?.hasFile && <button type="button" onClick={() => download(i)} className="inline-flex items-center gap-1 text-stone hover:text-rust cursor-pointer"><FileText size={11} /> {prev.fileName}</button>}
            </div>
          </div>
        );
      })}
      {!locked && (
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={busy} className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {busy ? <Loader size={12} /> : <Upload size={12} />} {h.submission ? "Save changes" : "Submit answers"}
          </button>
          <span className="text-[11px] text-stone">{missing.length ? `${h.questions.length - missing.length}/${h.questions.length} answered — every question needs an answer` : "All questions answered"}</span>
        </div>
      )}
      {msg && <p className="text-xs text-rust">{msg}</p>}
    </div>
  );
}

export default function StudentHomework() {
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [rows, setRows] = useState<HW[] | null>(null);
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef("");

  // Server-side: GET /api/student/homework?page&limit=20
  const load = useCallback(() => api.get("/api/student/homework", { params: { page, limit: 20 } }).then((r) => { setRows((prev) => appendPage(page, prev, r.data.homework)); setMeta(r.data.pagination || null); }).catch(() => setRows([])), [page]);
  useEffect(() => { load(); }, [load]);

  const pick = (id: string) => { target.current = id; fileRef.current?.click(); };
  const upload = async (f?: File) => {
    const id = target.current;
    if (!f || !id) return;
    if (!/\.(pdf|docx?)$/i.test(f.name)) return setMsg((m) => ({ ...m, [id]: "Upload a PDF or Word file." }));
    const fd = new FormData(); fd.append("file", f);
    setBusy(id); setMsg((m) => ({ ...m, [id]: "" }));
    try { await api.post(`/api/homework/${id}/submit`, fd, { headers: { "Content-Type": "multipart/form-data" } }); await load(); setMsg((m) => ({ ...m, [id]: "Submitted." })); }
    catch (e: unknown) { setMsg((m) => ({ ...m, [id]: (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Upload failed" })); }
    finally { setBusy(""); if (fileRef.current) fileRef.current.value = ""; }
  };

  if (!rows) return <div className="py-4 flex justify-center"><Loader size={22} /></div>;
  if (!rows.length) return null;

  return (
    <div className="card divide-y divide-line">
      <input ref={fileRef} type="file" hidden accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => upload(e.target.files?.[0])} />
      {rows.map((h) => {
        const s = h.submission; const ex = open === h._id;
        const overdue = !s && h.dueAt && new Date(h.dueAt) < new Date();
        return (
          <div key={h._id} className="p-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FilePen size={16} /></span>
              <button onClick={() => setOpen(ex ? "" : h._id)} className="min-w-0 flex-1 text-left cursor-pointer">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium truncate flex items-center gap-1">{h.title} <ChevronDown size={13} className={`text-stone transition-transform ${ex ? "rotate-180" : ""}`} /></p>
                  {h.classroom && <span className="font-label text-[10px] px-2 py-0.5 rounded-md border border-line bg-paper text-char">{h.classroom}</span>}
                </div>
                <p className={`text-xs mt-0.5 ${overdue ? "text-rust" : "text-stone"}`}>
                  By {h.teacher || "Teacher"}
                  {h.createdAt ? ` · Assigned: ${new Date(h.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  {h.dueAt ? ` · Due: ${new Date(h.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : " · No due date"}
                  {s?.submittedAt ? ` · Submitted on: ${new Date(s.submittedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  {` · ${h.questions.length} question${h.questions.length === 1 ? "" : "s"} · ${h.maxMarks} marks`}
                </p>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => setOpen(ex ? "" : h._id)} className="font-label text-xs rounded-lg border border-line bg-paper px-2.5 py-1.5 hover:border-rust cursor-pointer">
                  {ex ? "Hide" : "Open"}
                </button>
                {s?.marks != null ? <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2 py-0.5 inline-flex items-center gap-1"><CheckCircle2 size={11} /> {s.marks}/{h.maxMarks}</span>
                  : h.answerMode === "per_question"
                    ? <button onClick={() => setOpen(h._id)} className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer">
                        <FilePen size={12} /> {s?.answers?.length ? `${s.answers.length}/${h.questions.length} answered` : "Answer"}
                      </button>
                    : <button onClick={() => pick(h._id)} disabled={busy === h._id} className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                      {busy === h._id ? <Loader size={12} /> : <Upload size={12} />} {s ? "Re-upload" : "Upload answer"}
                    </button>}
              </div>
            </div>
            {(ex || msg[h._id]) && (
              <div className="mt-3 pl-12 space-y-2">
                {ex && s?.feedback && <p className="text-xs rounded-lg bg-paper border border-rust/30 px-3 py-2 font-medium">Teacher Feedback: {s.feedback}</p>}
                {ex && (h.announcements || []).map((a, i) => (
                  <p key={i} className="text-xs rounded-lg border border-rust/30 bg-rust/5 px-3 py-2 whitespace-pre-wrap"><b className="text-rust">Teacher · {new Date(a.at).toLocaleDateString()}:</b> {a.text}</p>
                ))}
                {ex && h.instructions && <p className="whitespace-pre-wrap text-stone">{h.instructions}</p>}
                {ex && h.answerMode === "per_question" && <PerQuestionAnswers key={s?.submittedAt || "new"} h={h} onSaved={load} />}
                {ex && h.answerMode !== "per_question" && h.questions.length > 0 && <ol className="list-decimal pl-5 space-y-1">{h.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q}</li>)}</ol>}
                {s && h.answerMode !== "per_question" && <p className="text-xs text-stone inline-flex items-center gap-1"><FileText size={12} /> {s.fileName} · submitted {new Date(s.submittedAt).toLocaleString()}</p>}
                {msg[h._id] && <p className="text-xs text-rust">{msg[h._id]}</p>}
              </div>
            )}
          </div>
        );
      })}
      {meta && <LoadMore page={meta.page} pages={meta.pages} total={meta.total} loading={page > meta.page} onMore={() => setPage(meta.page + 1)} />}
    </div>
  );
}
