"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Search, Pin, Megaphone } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, Empty, input } from "@/components/teacher/classrooms";
import Dropdown from "@/components/ui/Dropdown";

type Student = { email: string; name: string; vivas: number; avg: number | null; best: number | null; last: number | null; lastAt: string | null; weakTopics: string[]; groups: string[]; bySubject: Record<string, number> };
type Subj = { _id: string; classroomId?: string | null; subject: string; subjectCode: string; teacher: string; teacherId?: string; credits: number | null; hoursPerWeek: number | null; startDate: string | null; endDate: string | null; vivas: number; attempted: number; avg: number | null; weakTopics: string[] };
type Data = {
  batch: { _id: string; name: string; code: string; year: string; isAdvisor: boolean };
  groups: { _id: string; name: string; members: number }[];
  summary: { students: number; attempted: number; vivas: number; avg: number | null; bands: Record<string, number> };
  students: Student[];
  subjects: Subj[];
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
  const [open, setOpen] = useState<string | null>(null);

  // Assigned classes open as a full classroom (docs, vivas, homework, stream)
  const router = useRouter();
  useEffect(() => {
    api.get("/api/teacher/batches").then((r) => {
      const b = (r.data.batches || []).find((x: { _id: string; isAdvisor: boolean; teaching?: { classroomId: string }[] }) => x._id === id);
      if (b && !b.isAdvisor && b.teaching?.[0]) router.replace(`/teacher/classrooms/${b.teaching[0].classroomId}`);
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
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "Assigned classes", href: "/teacher/batches" }, { label: `${d.batch.name} · advisor` }]}
        title={d.batch.name}
        sub={<>{[d.batch.code, d.batch.year].filter(Boolean).join(" · ")}<span className="ml-2 inline-flex rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-0.5 text-[11px] font-medium">Faculty advisor · all subjects</span></>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Class average" value={<span className={tone(s.avg)}>{s.avg == null ? "—" : `${s.avg}%`}</span>} hint={`across ${s.vivas} vivas`} />
        <Stat label="Students attempted" value={`${s.attempted}/${s.students}`} hint={notAttempted ? `${notAttempted} haven't tried a viva` : "everyone has tried"} />
        <Stat label="Need help" value={<span className={needHelp.length ? "text-rust" : ""}>{needHelp.length}</span>} hint="average below 50%" />
        <Stat label="Subjects" value={d.subjects.length} hint={`${d.subjects.reduce((n, x) => n + (x.credits || 0), 0)} credits · ${d.groups.length} sections`} />
      </div>

      <div className="flex gap-6 border-b border-line">
        {([["results", "Results"], ["students", `Students (${d.students.length})`], ["stream", `Announcements (${d.announcements.length})`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px pb-3 font-label text-sm border-b-2 cursor-pointer ${tab === k ? "border-rust text-char font-semibold" : "border-transparent text-stone hover:text-char"}`}>{l}</button>
        ))}
      </div>

      {tab === "results" && (
        <div className="grid lg:grid-cols-[1fr_340px] gap-4">
          <div className="space-y-4 min-w-0">
          <div className="card overflow-hidden">
            <h2 className="font-label font-semibold px-5 py-4 border-b border-line">Subjects</h2>
            {!d.subjects.length ? <p className="px-5 py-6 text-sm text-stone">No subjects set for this class yet. As faculty advisor you can add them in the Admin Panel, on this class&apos;s Courses tab.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="px-5 py-2.5 font-medium">Subject</th><th className="px-3 py-2.5 font-medium">Teacher</th>
                  <th className="px-3 py-2.5 font-medium text-right">Credits</th><th className="px-3 py-2.5 font-medium text-right">Tested</th>
                  <th className="px-3 py-2.5 font-medium text-right">Avg</th><th className="px-5 py-2.5 font-medium">Weak topics</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {d.subjects.map((x) => (
                    <tr key={x._id}>
                      <td className="px-5 py-3">
                        {x.classroomId ? (
                          <Link href={`/teacher/classrooms/${x.classroomId}`} className="font-medium text-char hover:text-rust hover:underline">
                            {x.subject}
                          </Link>
                        ) : (
                          <p className="font-medium">{x.subject}</p>
                        )}
                        <p className="text-xs text-stone">{[x.subjectCode, x.hoursPerWeek != null ? `${x.hoursPerWeek} h/wk` : ""].filter(Boolean).join(" · ")}</p>
                      </td>
                      <td className="px-3 py-3 text-stone">
                        {x.teacher ? (
                          x.teacherId ? (
                            <Link href={`/teacher/teachers/${x.teacherId}`} className="text-rust hover:underline font-medium">
                              {x.teacher}
                            </Link>
                          ) : x.teacher
                        ) : "—"}
                      </td>
                      <td className="px-3 py-3 text-right font-label">{x.credits ?? "—"}</td>
                      <td className="px-3 py-3 text-right font-label text-stone">{x.attempted}/{s.students}</td>
                      <td className={`px-3 py-3 text-right font-label font-bold ${tone(x.avg)}`}>{x.avg == null ? "—" : `${x.avg}%`}</td>
                      <td className="px-5 py-3"><div className="flex flex-wrap gap-1">{x.weakTopics.map((t) => <span key={t} className="rounded-full bg-amber-500/12 text-amber-700 px-2 py-0.5 text-[11px]">{t}</span>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </div>
          <div className="card overflow-hidden">
            <h2 className="font-label font-semibold px-5 py-4 border-b border-line">Lowest scores first</h2>
            {!d.students.some((x) => x.avg != null) ? <p className="px-5 py-8 text-sm text-stone text-center">No vivas completed in this class yet.</p> : (
              <ul className="divide-y divide-line">
                {[...d.students].filter((x) => x.avg != null).sort((a, b) => (a.avg ?? 0) - (b.avg ?? 0)).slice(0, 10).map((x) => (
                  <li key={x.email} className="px-5 py-3 flex items-center gap-4 text-sm">
                    <button onClick={() => setOpen(x.email)} className="min-w-0 flex-1 text-left hover:text-rust cursor-pointer">
                      <p className="font-medium truncate">{x.name || x.email.split("@")[0]}</p>
                      <p className="text-xs text-stone truncate">{x.weakTopics.length ? `Weak: ${x.weakTopics.join(", ")}` : x.email}</p>
                    </button>
                    <div className="w-32 h-1.5 rounded-full bg-line hidden sm:block"><div className="h-full rounded-full bg-rust" style={{ width: `${x.avg}%` }} /></div>
                    <span className={`font-label font-bold w-12 text-right ${tone(x.avg)}`}>{x.avg}%</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
            <Dropdown
              value={section}
              onChange={setSection}
              label="Filter by section"
              options={[
                { value: "", label: "All sections" },
                ...d.groups.map((g) => ({ value: g.name, label: g.name })),
              ]}
            />
            <Dropdown
              value={sort}
              onChange={(v) => setSort(v as typeof sort)}
              label="Sort students"
              options={[
                { value: "avg", label: "Highest score" },
                { value: "low", label: "Lowest score" },
                { value: "name", label: "Name" },
              ]}
            />
          </div>
          {!rows.length ? <p className="px-5 py-8 text-sm text-stone text-center">No students match.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="px-5 py-3 font-medium">Student</th><th className="px-4 py-3 font-medium">Section</th>
                  <th className="px-4 py-3 font-medium text-right">Vivas</th><th className="px-4 py-3 font-medium text-right">Avg</th>
                  {d.subjects.map((x) => <th key={x._id} className="px-3 py-3 font-medium text-right whitespace-nowrap" title={x.subject}>{x.subjectCode || x.subject}</th>)}
                  <th className="px-5 py-3 font-medium">Weak topics</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((x) => (
                    <tr key={x.email} className="hover:bg-paper/50">
                      <td className="px-5 py-3"><button onClick={() => setOpen(x.email)} className="font-medium hover:text-rust cursor-pointer text-left">{x.name || x.email.split("@")[0]}</button><p className="text-xs text-stone">{x.email}</p></td>
                      <td className="px-4 py-3 text-stone text-xs">{x.groups.join(", ")}</td>
                      <td className="px-4 py-3 text-right font-label">{x.vivas}</td>
                      <td className={`px-4 py-3 text-right font-label font-bold ${tone(x.avg)}`}>{x.avg == null ? "—" : `${x.avg}%`}</td>
                      {d.subjects.map((sb) => { const v = x.bySubject?.[sb._id]; return <td key={sb._id} className={`px-3 py-3 text-right font-label ${tone(v ?? null)}`}>{v == null ? "—" : `${v}%`}</td>; })}
                      <td className="px-5 py-3"><div className="flex flex-wrap gap-1">{x.weakTopics.map((t) => <span key={t} className="rounded-full bg-amber-500/12 text-amber-700 px-2 py-0.5 text-[11px]">{t}</span>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {open && <StudentAcross batchId={id} email={open} onClose={() => setOpen(null)} />}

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

type Across = { student: { email: string; name: string }; subjects: Subj[]; sessions: { _id: string; subjectId: string | null; doc: string; pct: number; completedAt: string; weakTopics: string[] }[] };

/** Faculty advisor: one student across every subject of the class. */
function StudentAcross({ batchId, email, onClose }: { batchId: string; email: string; onClose: () => void }) {
  const [d, setD] = useState<Across | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get(`/api/teacher/batches/${batchId}/students/${encodeURIComponent(email)}`).then((r) => setD(r.data)).catch((e) => setErr(e?.response?.data?.message || "Couldn't load student"));
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [batchId, email, onClose]);
  const rows = (d?.subjects || []).map((sb) => {
    const ss = (d?.sessions || []).filter((x) => x.subjectId === sb._id);
    const weak: Record<string, number> = {};
    ss.forEach((x) => x.weakTopics.forEach((t) => (weak[t] = (weak[t] || 0) + 1)));
    return { sb, n: ss.length, avg: ss.length ? Math.round(ss.reduce((a, x) => a + x.pct, 0) / ss.length) : null, last: ss[0] || null,
      weak: Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t) };
  });
  const credits = rows.filter((r) => r.avg != null && r.sb.credits);
  const weighted = credits.length ? Math.round(credits.reduce((a, r) => a + (r.avg as number) * (r.sb.credits as number), 0) / credits.reduce((a, r) => a + (r.sb.credits as number), 0)) : null;
  const subjectName = new Map((d?.subjects || []).map((x) => [x._id, x.subject]));

  return (
    <div className="fixed inset-0 z-50 bg-char/40 flex justify-end" onClick={onClose}>
      <div className="modal-panel w-full max-w-2xl h-full bg-paper-2 overflow-y-auto shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 modal-panel bg-paper-2 border-b border-line px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-label text-[11px] uppercase tracking-[0.18em] text-[#2f6f6a]">Across all subjects</p>
            <h2 className="font-label font-bold text-xl truncate">{d?.student.name || email.split("@")[0]}</h2>
            <p className="text-xs text-stone">{email}</p>
          </div>
          <button onClick={onClose} className="text-stone hover:text-rust text-sm cursor-pointer">Close</button>
        </div>
        {err ? <p className="m-6 border border-rust/40 text-rust px-4 py-3 text-sm">{err}</p> : !d ? <div className="py-20 flex justify-center"><Loader size={40} /></div> : (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Credit-weighted avg" value={<span className={tone(weighted)}>{weighted == null ? "—" : `${weighted}%`}</span>} hint={`${credits.length} of ${rows.length} subjects`} />
              <Stat label="Vivas" value={d.sessions.length} hint="all subjects" />
              <Stat label="Below 50%" value={<span className="text-rust">{rows.filter((r) => r.avg != null && r.avg < 50).length}</span>} hint="subjects" />
            </div>
            <div className="card overflow-hidden">
              <h3 className="font-label font-semibold px-5 py-3 border-b border-line">By subject</h3>
              {!rows.length ? <p className="px-5 py-6 text-sm text-stone">No subjects set for this class.</p> : (
                <ul className="divide-y divide-line">
                  {rows.map((r) => (
                    <li key={r.sb._id} className="px-5 py-3 text-sm">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium truncate">{r.sb.subject}{r.sb.credits != null && <span className="text-xs text-stone font-normal"> · {r.sb.credits} cr</span>}</p>
                          <p className="text-xs text-stone truncate">{r.sb.teacher} · {r.n} viva{r.n === 1 ? "" : "s"}{r.weak.length ? ` · weak: ${r.weak.join(", ")}` : ""}</p>
                        </div>
                        <div className="w-24 h-1.5 rounded-full bg-line hidden sm:block"><div className="h-full rounded-full bg-rust" style={{ width: `${r.avg ?? 0}%` }} /></div>
                        <span className={`font-label font-bold w-12 text-right ${tone(r.avg)}`}>{r.avg == null ? "—" : `${r.avg}%`}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="card overflow-hidden">
              <h3 className="font-label font-semibold px-5 py-3 border-b border-line">Recent vivas</h3>
              {!d.sessions.length ? <p className="px-5 py-6 text-sm text-stone">No vivas yet.</p> : (
                <ul className="divide-y divide-line">
                  {d.sessions.slice(0, 15).map((x) => (
                    <li key={x._id} className="px-5 py-2.5 text-sm flex items-center justify-between gap-3">
                      <span className="min-w-0"><span className="block truncate font-medium">{x.doc}</span>
                        <span className="block text-xs text-stone">{x.subjectId ? subjectName.get(x.subjectId) : "Other"} · {new Date(x.completedAt).toLocaleDateString()}</span></span>
                      <span className={`font-label font-bold ${tone(x.pct)}`}>{x.pct}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
