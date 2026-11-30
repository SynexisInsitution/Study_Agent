"use client";

// One section × one classroom: class default access + per-student exceptions
// (No access / Outline only / Chat / Chat + read PDF).

import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, School, BookOpen, MessageSquare, List, Ban, RotateCcw } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, errMsg } from "@/components/teacher/classrooms";

type Mode = "none" | "see" | "assign" | "full";
type Cls = { _id: string; name: string; sections: { sectionId: string; mode: Exclude<Mode, "none"> }[]; members: { email: string; name: string }[]; overrides: { email: string; sectionId: string; mode: Mode }[] };
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; topics: { title: string; subtopics: string[] }[] };
type Data = { doc: { fileName: string }; sections: Section[]; classes: Cls[] };

const MODES: { v: Mode; label: string; sub: string; I: typeof Ban; cls: string }[] = [
  { v: "full", label: "Chat + read PDF", sub: "AI tutor and the pages", I: BookOpen, cls: "bg-[#2f6f6a] text-white border-[#2f6f6a]" },
  { v: "assign", label: "Chat", sub: "AI tutor on this section", I: MessageSquare, cls: "bg-[#2f6f6a]/15 text-[#2f6f6a] border-[#2f6f6a]/40" },
  { v: "see", label: "Outline only", sub: "Topic list, no chat", I: List, cls: "bg-[#d9a441]/15 text-[#8a6417] border-[#d9a441]/40" },
  { v: "none", label: "No access", sub: "Hidden for this student", I: Ban, cls: "bg-rust/10 text-rust border-rust/40" },
];
const M = Object.fromEntries(MODES.map((m) => [m.v, m])) as Record<Mode, (typeof MODES)[number]>;

export default function SectionClassPage() {
  const { id, sectionId } = useParams<{ id: string; sectionId: string }>();
  const classId = useSearchParams().get("class") || "";
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");

  const load = useCallback(() => api.get(`/api/teacher/docs/${id}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load"))), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="m-8 border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const s = d.sections.find((x) => x._id === sectionId);
  const c = d.classes.find((x) => x._id === classId);
  if (!s || !c) return <p className="m-8 text-sm text-stone">This section isn&apos;t open to that classroom. <Link href={`/teacher/docs/${id}`} className="text-rust">Back to the doc</Link></p>;
  const classMode = c.sections.find((x) => x.sectionId === sectionId)?.mode;
  if (!classMode) return <p className="m-8 text-sm text-stone">{c.name} doesn&apos;t study this section. <Link href={`/access/${id}?view=sections`} className="text-rust">Manage sections</Link></p>;
  const ov = (email: string) => c.overrides.find((o) => o.email === email && o.sectionId === sectionId)?.mode;

  const put = async (key: string, body: { email?: string; mode: Mode | null }) => {
    setBusy(key);
    try { await api.put(`/api/teacher/docs/${id}/classes/${classId}/overrides`, { sectionId, ...body }); await load(); }
    catch (e) { setError(errMsg(e, "Couldn't update")); } finally { setBusy(""); }
  };
  const members = c.members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const eff = (e: string) => (ov(e) ?? classMode) as Mode;
  const count = (m: Mode) => c.members.filter((x) => eff(x.email) === m).length;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Docs", href: "/teacher/docs" }, { label: d.doc.fileName, href: `/teacher/docs/${id}` }, { label: s.title }]}
        title={s.title} sub={`pp. ${s.pageStart}–${s.pageEnd} · ${c.name} · ${c.members.length} students`} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {MODES.map((m) => <Stat key={m.v} label={m.label} value={count(m.v)} />)}
      </div>

      <section className="card p-5 space-y-3">
        <h3 className="font-semibold flex items-center gap-2"><School size={15} className="text-[#2f6f6a]" /> Default for {c.name}</h3>
        <p className="text-xs text-stone">Applies to every student without an exception below.</p>
        <div className="flex flex-wrap gap-2">
          {MODES.filter((m) => m.v !== "none").map((m) => (
            <button key={m.v} onClick={() => m.v !== classMode && put("class", { mode: m.v })} disabled={busy === "class"}
              className={`border px-3 py-2 text-left cursor-pointer disabled:opacity-50 ${classMode === m.v ? m.cls : "border-line hover:border-[#2f6f6a]"}`}>
              <span className="flex items-center gap-1.5 text-sm font-medium"><m.I size={13} />{m.label}</span>
              <span className="block text-[11px] opacity-80">{m.sub}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-line flex flex-wrap items-center gap-3">
          <h3 className="font-semibold flex-1">Students</h3>
          <label className="flex items-center gap-2 border border-line bg-paper px-3 py-1.5 w-64 focus-within:border-rust">
            <Search size={13} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students…" className="bg-transparent outline-none text-sm w-full" />
          </label>
        </div>
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const o = ov(m.email);
            const e = eff(m.email);
            return (
              <li key={m.email} className="px-5 py-3 flex flex-wrap items-center gap-3">
                <Link href={`/teacher/students/${encodeURIComponent(m.email)}`} className="min-w-0 flex-1 hover:text-rust">
                  <span className="block font-medium truncate">{m.name || m.email}</span>
                  <span className="block text-[11px] text-stone truncate">{m.email}{o ? " · exception" : " · class default"}</span>
                </Link>
                <div className="flex flex-wrap gap-1">
                  {MODES.map((x) => (
                    <button key={x.v} title={x.sub} disabled={busy === m.email}
                      onClick={() => put(m.email, { email: m.email, mode: x.v === classMode ? null : x.v })}
                      className={`text-[11px] border px-2 py-1 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${e === x.v ? x.cls : "border-line text-stone hover:border-char/40"}`}>
                      <x.I size={11} />{x.label}
                    </button>
                  ))}
                  {o && <button onClick={() => put(m.email, { email: m.email, mode: null })} title="Back to class default" className="text-[11px] px-1.5 text-stone hover:text-rust cursor-pointer"><RotateCcw size={12} /></button>}
                </div>
              </li>
            );
          })}
          {!members.length && <li className="px-5 py-6 text-sm text-stone">No students match.</li>}
        </ul>
      </section>

      {s.topics.length > 0 && (
        <section className="card p-5">
          <h3 className="font-semibold mb-2">Topics in this section</h3>
          <div className="flex flex-wrap gap-1.5">{s.topics.flatMap((t) => [t.title, ...t.subtopics]).map((t) => <span key={t} className="text-xs border border-line px-2 py-0.5">{t}</span>)}</div>
        </section>
      )}
    </div>
  );
}
