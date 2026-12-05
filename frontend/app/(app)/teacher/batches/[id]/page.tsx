"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Search, Pin, Megaphone } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, Empty, input } from "@/components/teacher/classrooms";

type Student = { email: string; name: string; vivas: number; avg: number | null; best: number | null; last: number | null; lastAt: string | null; weakTopics: string[]; groups: string[] };
type Data = {
  batch: { _id: string; name: string; code: string; year: string; isAdvisor: boolean };
  groups: { _id: string; name: string; members: number }[];
  summary: { students: number; attempted: number; vivas: number; avg: number | null; bands: Record<string, number> };
  students: Student[];
  recent: { _id: string; email: string; name: string; doc: string; pct: number; completedAt: string }[];
  announcements: { _id: string; authorName: string; title: string; text: string; pinned: boolean; createdAt: string }[];
};
type Tab = "results" | "students" | "stream";

const tone = (p: number | null) => (p == null ? "text-stone" : p >= 85 ? "text-[#2f6f6a]" : p >= 70 ? "text-char" : p >= 50 ? "text-amber-700" : "text-rust");

export default function TeacherBatchPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("results");
  const [q, setQ] = useState("");
  const [section, setSection] = useState("");
  const [sort, setSort] = useState<"avg" | "low" | "name">("avg");

  // Assigned classes open as a full classroom (docs, vivas, homework, stream)
  const router = useRouter();
  useEffect(() => {
    api.get("/api/teacher/batches").then((r) => {
      const cid = (r.data.batches || []).find((b: { _id: string; classroomId?: string }) => b._id === id)?.classroomId;
      if (cid) router.replace(`/teacher/classrooms/${cid}`);
    }).catch(() => {});
  }, [id, router]);

  useEffect(() => { api.get(`/api/teacher/batches/${id}`).then((r) => setD(r.data)).catch((e) => setError(e?.response?.data?.message || "Couldn't load batch")); }, [id]);

  const rows = useMemo(() => {
    const s = q.toLowerCase();
    return (d?.students || [])
      .filter((x) => (!section || x.groups.includes(section)) && (!s || x.email.includes(s) || x.name.toLowerCase().includes(s)))
      .sort((a, b) => sort === "name" ? (a.name || a.email).localeCompare(b.name || b.email) : sort === "low" ? (a.avg ?? 101) - (b.avg ?? 101) : (b.avg ?? -1) - (a.avg ?? -1));
  }, [d, q, section, sort]);

  if (error) return <div className="p-8"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const s = d.summary;
  const maxBand = Math.max(1, ...Object.values(s.bands));
  const notAttempted = d.students.filter((x) => !x.vivas).length;
  const needHelp = d.students.filter((x) => x.avg != null && x.avg < 50);

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "Assigned classes", href: "/teacher/batches" }, { label: d.batch.name }]}
        title={d.batch.name}
        sub={<>{[d.batch.code, d.batch.year].filter(Boolean).join(" · ")}{d.batch.isAdvisor && <span className="ml-2 inline-flex rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium">You advise this class</span>}</>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Class average" value={<span className={tone(s.avg)}>{s.avg == null ? "—" : `${s.avg}%`}</span>} hint={`across ${s.vivas} vivas`} />
        <Stat label="Students attempted" value={`${s.attempted}/${s.students}`} hint={notAttempted ? `${notAttempted} haven't tried a viva` : "everyone has tried"} />
        <Stat label="Need help" value={<span className={needHelp.length ? "text-rust" : ""}>{needHelp.length}</span>} hint="average below 50%" />
        <Stat label="Sections" value={d.groups.length} hint={d.groups.map((g) => g.name).join(", ") || "—"} />
      </div>

      <div className="flex gap-6 border-b border-line">
        {([["results", "Results"], ["students", `Students (${d.students.length})`], ["stream", `Announcements (${d.announcements.length})`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px pb-3 font-label text-sm border-b-2 cursor-pointer ${tab === k ? "border-rust text-char font-semibold" : "border-transparent text-stone hover:text-char"}`}>{l}</button>
        ))}
      </div>

      {tab === "results" && (
        <div className="grid lg:grid-cols-[1fr_340px] gap-4">
          <div className="card overflow-hidden">
            <h2 className="font-label font-semibold px-5 py-4 border-b border-line">Lowest scores first</h2>
            {!d.students.some((x) => x.avg != null) ? <p className="px-5 py-8 text-sm text-stone text-center">No vivas completed in this class yet.</p> : (
              <ul className="divide-y divide-line">
                {[...d.students].filter((x) => x.avg != null).sort((a, b) => (a.avg ?? 0) - (b.avg ?? 0)).slice(0, 10).map((x) => (
                  <li key={x.email} className="px-5 py-3 flex items-center gap-4 text-sm">
                    <Link href={`/teacher/students/${encodeURIComponent(x.email)}`} className="min-w-0 flex-1 hover:text-rust">
                      <p className="font-medium truncate">{x.name || x.email.split("@")[0]}</p>
                      <p className="text-xs text-stone truncate">{x.weakTopics.length ? `Weak: ${x.weakTopics.join(", ")}` : x.email}</p>
                    </Link>
                    <div className="w-32 h-1.5 rounded-full bg-line hidden sm:block"><div className="h-full rounded-full bg-rust" style={{ width: `${x.avg}%` }} /></div>
                    <span className={`font-label font-bold w-12 text-right ${tone(x.avg)}`}>{x.avg}%</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-4">
            <div className="card p-5">
              <h2 className="font-label font-semibold mb-4">Score distribution</h2>
              <div className="space-y-3">
                {Object.entries(s.bands).map(([band, n]) => (
                  <div key={band}>
                    <div className="flex justify-between text-xs mb-1"><span className="text-stone">{band}%</span><span className="font-label">{n}</span></div>
                    <div className="h-2 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${(n / maxBand) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="card overflow-hidden">
              <h2 className="font-label font-semibold px-5 py-4 border-b border-line">Recent vivas</h2>
              {!d.recent.length ? <p className="px-5 py-4 text-sm text-stone">None yet.</p> : (
                <ul className="divide-y divide-line">
                  {d.recent.slice(0, 8).map((v) => (
                    <li key={v._id} className="px-5 py-2.5 text-sm flex items-center justify-between gap-2">
                      <span className="min-w-0"><span className="font-medium block truncate">{v.name || v.email.split("@")[0]}</span><span className="text-xs text-stone truncate block">{v.doc}</span></span>
                      <span className={`font-label font-bold ${tone(v.pct)}`}>{v.pct}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "students" && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-line">
            <label className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 w-full max-w-xs focus-within:border-rust">
              <Search size={14} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students…" className="bg-transparent outline-none text-sm w-full" />
            </label>
            <select value={section} onChange={(e) => setSection(e.target.value)} className={`${input} !w-auto`}>
              <option value="">All sections</option>
              {d.groups.map((g) => <option key={g._id} value={g.name}>{g.name}</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={`${input} !w-auto`}>
              <option value="avg">Highest score</option><option value="low">Lowest score</option><option value="name">Name</option>
            </select>
          </div>
          {!rows.length ? <p className="px-5 py-8 text-sm text-stone text-center">No students match.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="px-5 py-3 font-medium">Student</th><th className="px-4 py-3 font-medium">Section</th>
                  <th className="px-4 py-3 font-medium text-right">Vivas</th><th className="px-4 py-3 font-medium text-right">Avg</th>
                  <th className="px-4 py-3 font-medium text-right">Best</th><th className="px-5 py-3 font-medium">Weak topics</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((x) => (
                    <tr key={x.email} className="hover:bg-paper/50">
                      <td className="px-5 py-3"><Link href={`/teacher/students/${encodeURIComponent(x.email)}`} className="font-medium hover:text-rust">{x.name || x.email.split("@")[0]}</Link><p className="text-xs text-stone">{x.email}</p></td>
                      <td className="px-4 py-3 text-stone text-xs">{x.groups.join(", ")}</td>
                      <td className="px-4 py-3 text-right font-label">{x.vivas}</td>
                      <td className={`px-4 py-3 text-right font-label font-bold ${tone(x.avg)}`}>{x.avg == null ? "—" : `${x.avg}%`}</td>
                      <td className="px-4 py-3 text-right font-label text-stone">{x.best == null ? "—" : `${x.best}%`}</td>
                      <td className="px-5 py-3"><div className="flex flex-wrap gap-1">{x.weakTopics.map((t) => <span key={t} className="rounded-full bg-amber-500/12 text-amber-700 px-2 py-0.5 text-[11px]">{t}</span>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "stream" && (
        <div className="max-w-3xl space-y-3">
          {!d.announcements.length ? <Empty title="No announcements">Announcements posted from the admin panel for this class show up here.</Empty> :
            d.announcements.map((a) => (
              <div key={a._id} className={`card p-5 ${a.pinned ? "border-rust/40" : ""}`}>
                <div className="flex items-center gap-2 text-xs text-stone">
                  <Megaphone size={13} className="text-rust" /><span className="font-medium text-char">{a.authorName}</span>
                  · {new Date(a.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                  {a.pinned && <span className="inline-flex items-center gap-1 text-rust"><Pin size={11} /> Pinned</span>}
                </div>
                {a.title && <h3 className="font-semibold mt-3">{a.title}</h3>}
                <p className="text-sm whitespace-pre-wrap mt-1">{a.text}</p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
