"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileText, Users, Mic, XCircle, CheckCircle2, ChevronRight, BookOpen, Layers } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, errMsg } from "@/components/teacher/classrooms";

type Item = { vivaId: string; email: string; name: string; doc: string; docId: string; parentTopic: string; question: string; score: number | null; verdict: string | null; transcript: string | null; feedback: string | null; covered: string[]; missed: string[]; keyPoints: string[]; sourceExcerpt: string; at: string; classes: string[] };
type Data = {
  topic: string; parents: string[]; docs: { _id: string; fileName: string }[]; score: number | null; answers: number;
  students: { email: string; name: string; classes: string[]; avg: number; attempts: number }[];
  commonlyMissed: { point: string; n: number }[];
  items: Item[];
};
const tone = (v: number | null) => (v == null ? "text-stone" : v >= 80 ? "text-[#2f6f6a]" : v >= 50 ? "text-[#8a6417]" : "text-rust");

export default function TopicPage() {
  const { name } = useParams<{ name: string }>();
  const topic = decodeURIComponent(name);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(0);

  useEffect(() => {
    api.get("/api/teacher/topics/detail", { params: { name: topic } }).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load topic")));
  }, [topic]);

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} label="Loading topic" /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Performance", href: "/teacher/home/performance" }, { label: "Topic" }]} title={d.topic}
        sub={d.parents.length ? `Part of: ${d.parents.join(" · ")}` : undefined} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[["Average score", d.score == null ? "—" : `${d.score}%`, <Layers key="a" size={15} />, "across all answers"],
          ["Answers", d.answers, <Mic key="b" size={15} />, "viva questions on this topic"],
          ["Students", d.students.length, <Users key="c" size={15} />, `${d.students.filter((s) => s.avg < 50).length} below 50%`],
          ["Source docs", d.docs.length, <FileText key="d" size={15} />, d.docs.map((x) => x.fileName).join(", ")]].map(([l, v, i, h]) => (
          <div key={l as string} className="card p-4 min-w-0">
            <div className="flex items-center justify-between text-stone"><span className="text-xs font-medium">{l as string}</span><span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center">{i as React.ReactNode}</span></div>
            <p className={`font-label font-bold text-[26px] leading-none mt-2 ${l === "Average score" ? tone(d.score) : ""}`}>{v as React.ReactNode}</p>
            <p className="text-[11px] text-stone mt-1.5 truncate" title={h as string}>{h as string}</p>
          </div>
        ))}
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <section className="card overflow-hidden">
          <header className="px-5 py-4 border-b border-line"><h3 className="font-semibold">Students on this topic</h3><p className="text-xs text-stone">Weakest first · click to open their profile</p></header>
          <ul className="divide-y divide-line">
            {d.students.map((s) => (
              <li key={s.email}>
                <Link href={`/teacher/students/${encodeURIComponent(s.email)}`} className="px-5 py-3 flex items-center gap-3 hover:bg-paper/60">
                  <span className="w-8 h-8 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs">{(s.name || s.email)[0]?.toUpperCase()}</span>
                  <span className="flex-1 min-w-0"><span className="block truncate text-sm">{s.name}</span><span className="block text-[11px] text-stone truncate">{s.classes.join(", ") || s.email}</span></span>
                  <div className="w-28 h-1.5 rounded-full bg-line hidden sm:block"><div className="h-full rounded-full bg-rust" style={{ width: `${s.avg}%` }} /></div>
                  <span className={`font-label text-sm w-12 text-right ${tone(s.avg)}`}>{s.avg}%</span>
                  <span className="text-[11px] text-stone w-16 text-right">{s.attempts} ans</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-5">
          <h3 className="font-semibold">Most often missed</h3>
          <p className="text-xs text-stone mb-3">Key points students left out on this topic</p>
          {d.commonlyMissed.length ? (
            <ul className="space-y-2 text-sm">
              {d.commonlyMissed.map((m) => (
                <li key={m.point} className="flex gap-2 items-start"><XCircle size={14} className="text-rust mt-0.5 shrink-0" /><span className="flex-1">{m.point}</span><span className="font-label text-xs text-stone">×{m.n}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-stone">Nothing missed yet.</p>}
        </section>
      </div>

      <section className="space-y-3">
        <h3 className="font-semibold">Every question asked on this topic</h3>
        {d.items.map((it, i) => {
          const pc = it.score == null ? null : it.score * 10;
          const isOpen = open === i;
          return (
            <article key={i} className="card overflow-hidden">
              <button onClick={() => setOpen(isOpen ? null : i)} className="w-full text-left p-4 flex items-start gap-4 hover:bg-paper/50 cursor-pointer">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{it.question}</p>
                  <p className="text-[11px] text-stone mt-1">{it.name} · {it.doc}{it.parentTopic ? ` · ${it.parentTopic}` : ""} · {new Date(it.at).toLocaleDateString()}</p>
                </div>
                <span className={`font-label font-bold shrink-0 ${tone(pc)}`}>{it.score ?? "—"}<span className="text-xs text-stone">/10</span></span>
                <ChevronRight size={16} className={`text-stone shrink-0 mt-1 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </button>
              {isOpen && (
                <div className="border-t border-line p-5 grid lg:grid-cols-2 gap-5 text-sm">
                  <div className="space-y-3">
                    <p className="text-xs font-medium text-stone flex items-center gap-1.5"><Mic size={12} /> Answer</p>
                    <blockquote className="rounded-xl bg-paper p-4 border-l-2 border-rust leading-relaxed">{it.transcript || <span className="text-stone">No answer</span>}</blockquote>
                    {it.feedback && <p className="leading-relaxed"><span className="text-stone">Feedback: </span>{it.feedback}</p>}
                    <Link href={`/teacher/vivas/${it.vivaId}`} className="inline-flex items-center gap-1 text-xs font-label text-rust hover:underline">Open full viva report →</Link>
                  </div>
                  <div className="space-y-3">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#2f6f6a]/8 p-3"><p className="text-xs font-medium text-[#2f6f6a] mb-1">Covered</p>{it.covered.length ? it.covered.map((c) => <p key={c} className="flex gap-1.5"><CheckCircle2 size={13} className="text-[#2f6f6a] mt-0.5 shrink-0" />{c}</p>) : <p className="text-stone">—</p>}</div>
                      <div className="rounded-xl bg-rust/8 p-3"><p className="text-xs font-medium text-rust mb-1">Missed</p>{it.missed.length ? it.missed.map((c) => <p key={c} className="flex gap-1.5"><XCircle size={13} className="text-rust mt-0.5 shrink-0" />{c}</p>) : <p className="text-stone">—</p>}</div>
                    </div>
                    {it.sourceExcerpt && <div><p className="text-xs font-medium text-stone mb-1 flex items-center gap-1.5"><BookOpen size={12} /> From the doc</p><p className="rounded-xl border border-dashed border-line p-3 text-stone italic line-clamp-6">{it.sourceExcerpt}</p></div>}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
