"use client";

// Student side of written assignments: read the questions, upload a PDF / Word answer.

import { useCallback, useEffect, useRef, useState } from "react";
import { FilePen, Upload, CheckCircle2, ChevronDown, FileText } from "lucide-react";
import api from "@/lib/axios/api";
import { LoadMore, appendPage, type PageMeta } from "@/components/ui/Pager";
import { Loader } from "@/components/brand/Logo";

type HW = {
  _id: string; title: string; instructions: string; questions: string[]; announcements?: { text: string; at: string }[]; maxMarks: number; dueAt: string | null; teacher: string;
  submission: { _id: string; fileName: string; submittedAt: string; marks: number | null; feedback: string } | null;
};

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
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FilePen size={16} /></span>
              <button onClick={() => setOpen(ex ? "" : h._id)} className="min-w-0 flex-1 text-left cursor-pointer">
                <p className="font-medium truncate flex items-center gap-1">{h.title} <ChevronDown size={13} className={`text-stone transition-transform ${ex ? "rotate-180" : ""}`} /></p>
                <p className={`text-xs ${overdue ? "text-rust" : "text-stone"}`}>{h.teacher}{h.dueAt ? ` · due ${new Date(h.dueAt).toLocaleString()}` : ""} · {h.maxMarks} marks</p>
              </button>
              {s?.marks != null ? <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2 py-0.5 inline-flex items-center gap-1"><CheckCircle2 size={11} /> {s.marks}/{h.maxMarks}</span>
                : <button onClick={() => pick(h._id)} disabled={busy === h._id} className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                    {busy === h._id ? <Loader size={12} /> : <Upload size={12} />} {s ? "Re-upload" : "Upload answer"}
                  </button>}
            </div>
            {(ex || msg[h._id]) && (
              <div className="mt-3 pl-12 space-y-2">
                {ex && (h.announcements || []).map((a, i) => (
                  <p key={i} className="text-xs rounded-lg border border-rust/30 bg-rust/5 px-3 py-2 whitespace-pre-wrap"><b className="text-rust">Teacher · {new Date(a.at).toLocaleDateString()}:</b> {a.text}</p>
                ))}
                {ex && h.instructions && <p className="whitespace-pre-wrap text-stone">{h.instructions}</p>}
                {ex && h.questions.length > 0 && <ol className="list-decimal pl-5 space-y-1">{h.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q}</li>)}</ol>}
                {s && <p className="text-xs text-stone inline-flex items-center gap-1"><FileText size={12} /> {s.fileName} · submitted {new Date(s.submittedAt).toLocaleString()}</p>}
                {s?.feedback && <p className="text-xs rounded-lg bg-paper border border-line px-3 py-2">Feedback: {s.feedback}</p>}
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
