"use client";

// One student's submission: the uploaded file inline, their note, and the grading panel.

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Download, ChevronLeft, ChevronRight, ExternalLink, Clock, CheckCircle2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn, input, errMsg } from "@/components/teacher/classrooms";
import type { HWData } from "../page";

export default function SubmissionPage() {
  const { id, email: raw } = useParams<{ id: string; email: string }>();
  const email = decodeURIComponent(raw);
  const router = useRouter();
  const [d, setD] = useState<HWData | null>(null);
  const [url, setUrl] = useState("");
  const [marks, setMarks] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setUrl(""); setMsg("");
    api.get(`/api/homework/${id}`).then(async (r) => {
      const data: HWData = r.data; setD(data);
      const s = data.students.find((x) => x.email === email)?.submission;
      setMarks(s?.marks == null ? "" : String(s.marks)); setFeedback(s?.feedback || "");
      if (s && data.homework.answerMode !== "per_question") setUrl((await api.get(`/api/homework/submissions/${s._id}/download`)).data.url);
    }).catch((e) => setMsg(errMsg(e, "Couldn't load")));
  }, [id, email]);

  if (!d) return <div className="h-full flex items-center justify-center">{msg ? <p className="text-rust text-sm">{msg}</p> : <Loader size={48} />}</div>;
  const h = d.homework;
  const st = d.students.find((x) => x.email === email);
  const sub = st?.submission;
  const subs = d.students.filter((x) => x.submission);
  const idx = subs.findIndex((x) => x.email === email);
  const go = (i: number) => router.push(`/teacher/assignments/${id}/${encodeURIComponent(subs[i].email)}`);
  const isPdf = sub && /\.pdf$/i.test(sub.fileName);

  const save = async (next?: boolean) => {
    if (!sub) return;
    setBusy(true); setMsg("");
    try {
      const m = marks === "" ? null : Number(marks);
      await api.patch(`/api/homework/${id}/submissions/${sub._id}`, { marks: m, feedback });
      // reflect the new grade right away (badge, counts)
      setD((p) => p && { ...p, students: p.students.map((x) => (x.email === email && x.submission ? { ...x, submission: { ...x.submission, marks: m, feedback } } : x)) });
      setMsg("Saved.");
      if (next) {
        // next submission still waiting for a grade, after this one, wrapping around; none left → back to the list
        const order = [...subs.slice(idx + 1), ...subs.slice(0, idx)];
        const n = order.find((x) => x.submission!.marks == null);
        if (n) router.push(`/teacher/assignments/${id}/${encodeURIComponent(n.email)}`);
        else router.push(`/teacher/assignments/${id}`);
      }
    } catch (e) { setMsg(errMsg(e, "Couldn't save")); } finally { setBusy(false); }
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-4">
      <PageHeader crumbs={[{ label: "Assignments", href: "/teacher/assignments" }, { label: h.title, href: `/teacher/assignments/${id}` }, { label: st?.name || email, href: `/teacher/students/${encodeURIComponent(email)}` }]}
        title={<Link href={`/teacher/students/${encodeURIComponent(email)}`} className="hover:text-rust hover:underline underline-offset-4" title="Open student profile">{st?.name || email}</Link>}
        sub={<Link href={`/teacher/students/${encodeURIComponent(email)}`} className="hover:text-rust">{email} · view profile →</Link>}
        actions={<div className="flex items-center gap-1">
          <button onClick={() => go(idx - 1)} disabled={idx <= 0} className={btn.ghost} aria-label="Previous submission"><ChevronLeft size={15} /></button>
          <span className="font-label text-xs text-stone px-2">{idx + 1} / {subs.length}</span>
          <button onClick={() => go(idx + 1)} disabled={idx < 0 || idx >= subs.length - 1} className={btn.ghost} aria-label="Next submission"><ChevronRight size={15} /></button>
        </div>} />

      {!sub ? (
        <div className="card p-10 text-center text-sm text-stone">This student hasn&apos;t submitted yet. <Link href={`/teacher/assignments/${id}`} className="text-rust">Back to submissions</Link></div>
      ) : (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
          {h.answerMode === "per_question" ? (
          // per-question answers: each question with the student's typed answer and/or file
          <div className="space-y-3">
            {h.questions.map((q, i) => {
              const ans = sub.answers?.find((x) => x.qIndex === i);
              return (
                <div key={i} className="card p-4 space-y-2">
                  <p className="text-sm font-medium whitespace-pre-wrap"><span className="font-label text-xs text-stone mr-1.5">Q{i + 1}.</span>{q.text}</p>
                  {!ans ? <p className="text-xs text-rust">Not answered</p> : (
                    <>
                      {ans.text.trim() && <p className="text-sm whitespace-pre-wrap rounded-md bg-paper border border-line px-3 py-2">{ans.text}</p>}
                      {ans.hasFile && (
                        <button type="button" onClick={async () => { const { data } = await api.get(`/api/homework/submissions/${sub._id}/download`, { params: { q: i } }); window.open(data.url, "_blank"); }}
                          className="text-xs text-stone hover:text-rust inline-flex items-center gap-1 cursor-pointer"><ExternalLink size={12} /> {ans.fileName}</button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          ) : (
          <div className="card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-line flex items-center gap-3 text-sm">
              <span className="truncate flex-1 font-medium">{sub.fileName}</span>
              <span className="text-[11px] text-stone">{(sub.fileSize / 1048576).toFixed(1)} MB</span>
              {url && <a href={url} target="_blank" rel="noreferrer" className="text-xs text-stone hover:text-rust inline-flex items-center gap-1"><ExternalLink size={12} /> Open</a>}
              {url && <a href={url} download={sub.fileName} className="text-xs text-stone hover:text-rust inline-flex items-center gap-1"><Download size={12} /> Download</a>}
            </div>
            {!url ? <div className="h-[70vh] flex items-center justify-center"><Loader size={36} /></div>
              : isPdf ? <iframe src={url} title={sub.fileName} className="w-full h-[75vh] bg-white" />
              : <iframe src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`} title={sub.fileName} className="w-full h-[75vh] bg-white" />}
          </div>
          )}

          <aside className="space-y-4 xl:sticky xl:top-6">
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Grade</h3>
                {sub.marks != null ? <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2 py-0.5 inline-flex items-center gap-1"><CheckCircle2 size={11} /> Graded</span>
                  : <span className="text-[11px] font-label rounded-full bg-[#d9a441]/15 text-[#8a6417] px-2 py-0.5 inline-flex items-center gap-1"><Clock size={11} /> To grade</span>}
              </div>
              <p className="text-xs text-stone">Submitted {new Date(sub.submittedAt).toLocaleString()}{sub.late ? <b className="text-rust"> · late</b> : ""}</p>
              {sub.note && <p className="text-sm rounded-lg bg-paper border border-line px-3 py-2">“{sub.note}”</p>}
              <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Marks (out of {h.maxMarks})</span>
                <input type="number" min={0} max={h.maxMarks} value={marks} onChange={(e) => setMarks(e.target.value)} className={input} /></label>
              <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Feedback</span>
                <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={5} maxLength={5000} placeholder="What was good, what to fix…" className={`${input} resize-none`} /></label>
              {msg && <p className="text-xs text-stone">{msg}</p>}
              <div className="flex gap-2">
                <button onClick={() => save()} disabled={busy} className={`${btn.ghost} flex-1 justify-center`}>Save</button>
                <button onClick={() => save(true)} disabled={busy} className={`${btn.primary} flex-1 justify-center`}>{busy && <Loader size={14} />} {subs.some((x) => x.email !== email && x.submission!.marks == null) ? "Save & next" : "Save & finish"}</button>
              </div>
            </div>
            <div className="card p-5 space-y-2">
              <h3 className="font-semibold text-sm">Questions</h3>
              {h.instructions && <p className="text-xs text-stone whitespace-pre-wrap">{h.instructions}</p>}
              <ol className="list-decimal pl-5 text-sm space-y-1.5">{h.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q.text}</li>)}</ol>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
