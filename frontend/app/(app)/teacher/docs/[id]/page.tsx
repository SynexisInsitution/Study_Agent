"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileText, Layers, Users, School, Settings2, ExternalLink, ChevronRight, Loader2, Check, Plus } from "lucide-react";
import api from "@/lib/axios/api";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty, btn, errMsg } from "@/components/teacher/classrooms";
import { DocStatus } from "@/components/teacher/DocsLibrary";
import { useServerPage } from "@/components/ui/Pager";
import ClassSectionMatrix from "@/components/teacher/ClassSectionMatrix";

type Mode = "assign" | "full" | "see";
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus: string; parseProgress?: number; topicCount?: number; topics: { title: string; summary: string; subtopics: string[] }[] };
type ClassA = { _id: string; name: string; archived: boolean; students: number; emails: string[]; sections: { sectionId: string; mode: Mode }[] };
type Data = {
  doc: { _id: string; fileName: string; uploadedAt: string; fileSize?: number; pages: number | null; students: number };
  sections: Section[];
  legacyTopics: { title: string; summary: string }[];
  classes: ClassA[];
  classrooms: { _id: string; name: string; students: number }[];
  access: { email: string; sections: { sectionId: string; mode: Mode }[] }[];
};

const MODE_LABEL: Record<Mode, string> = { assign: "Chat", full: "Chat + read PDF", see: "Outline only" };
const TABS = ["Assigned classrooms", "Sections & topics", "Student access"] as const;

export default function DocPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<(typeof TABS)[number]>("tab", "Assigned classrooms");
  // draft: classId -> sectionId -> mode | undefined

  // Give / take away one section for one class (the class keeps its other sections)
  const [toggling, setToggling] = useState("");
  const [secTab, setSecTab] = useUrlState<string>("sections", "all");
  const [accTab, setAccTab] = useUrlState<string>("access", "all"); // Student access: "all", "direct" or a classroom id // Sections & topics: "all" or a classroom id
  const [confirm, dialog] = useConfirm();
  const toggleSection = async (c: ClassA, sid: string, on: boolean) => {
    const next = on ? c.sections.filter((x) => x.sectionId !== sid) : [...c.sections, { sectionId: sid, mode: "assign" as Mode }];
    if (!next.length) return confirm({
      title: `Remove this doc from ${c.name}?`, message: "That was the class's last section, so the class loses the doc entirely.",
      confirmLabel: "Remove from class", tone: "warning", icon: "alert",
      onConfirm: async () => { await api.delete(`/api/teacher/docs/${id}/classes/${c._id}`); load(); },
    });
    setToggling(`${c._id}:${sid}`);
    try {
      await api.put(`/api/teacher/docs/${id}/classes/${c._id}`, { sections: next });
      load();
    } finally { setToggling(""); }
  };
  const load = useCallback(() => {
    // lite=1: section list without topics — the Sections tab pages through /sections itself
    api.get(`/api/teacher/docs/${id}`, { params: { lite: "1" } }).then((r) => {
      setD(r.data);
      setDTick((t) => t + 1);
          }).catch((e) => setError(errMsg(e, "Couldn't load doc")));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Sections & topics tab: GET /api/teacher/docs/:id/sections?page&limit=20&topics=1[&classId]
  const [dTick, setDTick] = useState(0);
  const secPaged = useServerPage(async (page) => {
    const { data } = await api.get(`/api/teacher/docs/${id}/sections`, { params: { page, limit: 20, topics: "1", ...(secTab !== "all" ? { classId: secTab } : {}) } });
    return { items: data.sections as Section[], pagination: data.pagination };
  }, [id, secTab, dTick]);

  // poll while sections are parsing
  useEffect(() => {
    if (!d?.sections.some((s) => s.parseStatus === "parsing")) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [d, load]);


  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const totalTopics = d.sections.reduce((n, s) => n + (s.topicCount ?? s.topics.length), 0) + d.legacyTopics.length;
  const parsing = d.sections.filter((s) => s.parseStatus === "parsing").length;
  const parsed = d.sections.filter((s) => s.parseStatus === "parsed").length;
  const failed = d.sections.filter((s) => s.parseStatus === "failed").length;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Docs", href: "/teacher/docs" }, { label: d.doc.fileName }]}
        title={d.doc.fileName}
        sub={`Uploaded ${new Date(d.doc.uploadedAt).toLocaleDateString()}`}
        actions={<>
          <button
            type="button"
            className={btn.ghost}
            onClick={async () => {
              // Open a tab synchronously so the browser doesn't block it as a popup.
              const tab = window.open("", "_blank");
              try {
                const { data } = await api.get(`/api/files/${id}/download`);
                if (!data?.url) throw new Error("No URL");
                if (tab) tab.location.href = data.url; else window.open(data.url, "_blank");
              } catch (e) {
                tab?.close();
                alert(errMsg(e, "Couldn't open PDF"));
              }
            }}
          ><ExternalLink size={15} /> Open</button>
          <Link href={`/access/${id}?view=sections`} className={btn.ghost}><Settings2 size={15} /> Manage sections</Link>
        </>}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ["Sections", d.sections.length, <Layers key="l" size={15} />, parsing ? `${parsing} parsing…` : failed ? `${failed} failed` : `${parsed} ready`],
          ["Topics", totalTopics, <FileText key="f" size={15} />, "extracted from sections"],
          ["Classrooms", d.classes.length, <School key="s" size={15} />, `${d.classrooms.length - d.classes.filter((c) => !c.archived).length} more available`],
          ["Students with access", d.doc.students, <Users key="u" size={15} />, "via classes & direct shares"],
        ].map(([label, v, icon, hint]) => (
          <div key={label as string} className="card p-4">
            <div className="flex items-center justify-between text-stone"><span className="text-xs font-medium">{label as string}</span><span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center">{icon as React.ReactNode}</span></div>
            <p className="font-label font-bold text-[26px] leading-none mt-2">{v as number}</p>
            <p className="text-[11px] text-stone mt-1.5">{hint as string}</p>
          </div>
        ))}
      </div>

      <div role="tablist" className="flex gap-1 border-b border-line overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`font-label text-sm px-4 py-3 -mb-px border-b-2 whitespace-nowrap cursor-pointer ${tab === t ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>{t}</button>
        ))}
      </div>

      {tab === "Assigned classrooms" && <ClassSectionMatrix fileId={id} onChanged={load} />}

      {tab === "Sections & topics" && (
        <div className="space-y-3">
          {dialog}
          <div className="flex items-center gap-3">
            <DocStatus d={{ sections: d.sections.length, parsed, parsing, failed }} />
            <span className="text-xs text-stone">{totalTopics} topics extracted</span>
          </div>
          {d.classes.length > 0 && secTab === "all" && <p className="text-xs text-stone">Each section shows your classrooms. <b className="text-char">Filled</b> = that class studies it; click a class to add or remove the section for it.</p>}
          {d.classes.length > 0 && (
            <div className="flex flex-wrap gap-1 border-b border-line">
              {[{ _id: "all", name: "All sections", n: d.sections.length }, ...d.classes.map((c) => ({ _id: c._id, name: c.name, n: c.sections.length }))].map((t) => (
                <button key={t._id} onClick={() => setSecTab(t._id)}
                  className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer ${secTab === t._id ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
                  {t._id !== "all" && <School size={13} />}{t.name}<span className="font-label text-[10px] opacity-70">{t.n}</span>
                </button>
              ))}
            </div>
          )}
          {secTab !== "all" && !d.sections.some((s) => d.classes.find((c) => c._id === secTab)?.sections.some((x) => x.sectionId === s._id)) && (
            <p className="text-sm text-stone">This classroom has no sections of this doc yet. Add them from <b className="text-char">Manage sections</b>.</p>
          )}
          {(secPaged.items || []).map((s) => {
            const usedBy = d.classes.filter((c) => c.sections.some((x) => x.sectionId === s._id));
            return (
              <details key={s._id} className="card group">
                <summary className="list-none cursor-pointer p-4 flex flex-wrap items-center gap-3">
                  <ChevronRight size={15} className="text-stone group-open:rotate-90 transition-transform" />
                  {secTab === "all"
                    ? <span className="font-medium flex-1 min-w-0 truncate">{s.title}</span>
                    : <Link href={`/teacher/docs/${id}/sections/${s._id}?class=${secTab}`} onClick={(e) => e.stopPropagation()} className="font-medium flex-1 min-w-0 truncate hover:text-rust hover:underline underline-offset-4">{s.title} →</Link>}
                  <span className="font-label text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd}</span>
                  {s.parseStatus === "parsing" ? <span className="text-[11px] font-label text-stone inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" />{s.parseProgress ?? 0}%</span>
                    : s.parseStatus !== "parsed" ? <span className="text-[11px] font-label text-rust">{s.parseStatus}</span> : null}
                  <span className="text-[11px] font-label rounded-full bg-paper px-2 py-0.5">{s.topics.length} topics</span>
                  <span className="flex flex-wrap gap-1" title="Click a class to give or take away this section">
                    {d.classes.map((c) => {
                      const on = usedBy.includes(c);
                      return (
                        <button key={c._id} disabled={toggling === `${c._id}:${s._id}`}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSection(c, s._id, on); }}
                          className={`text-[11px] rounded-full border px-2 py-0.5 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${on ? "bg-[#2f6f6a] border-[#2f6f6a] text-white" : "border-line text-stone hover:border-[#2f6f6a] hover:text-[#2f6f6a]"}`}>
                          {toggling === `${c._id}:${s._id}` ? <Loader2 size={10} className="animate-spin" /> : on ? <Check size={10} /> : <Plus size={10} />}{c.name}
                        </button>
                      );
                    })}
                    {!d.classes.length && <span className="text-[11px] text-stone">Assign the doc to a classroom first</span>}
                  </span>
                </summary>
                {s.topics.length > 0 ? (
                  <ul className="border-t border-line divide-y divide-line">
                    {s.topics.map((t) => (
                      <li key={t.title} className="px-5 py-2.5 text-sm">
                        <p className="font-medium">{t.title}</p>
                        {t.summary && <p className="text-xs text-stone mt-0.5 line-clamp-2">{t.summary}</p>}
                        {t.subtopics.length > 0 && <div className="flex flex-wrap gap-1 mt-1.5">{t.subtopics.map((x) => <span key={x} className="text-[10.5px] rounded-full border border-line px-2 py-0.5 text-stone">{x}</span>)}</div>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-5 pb-4 text-xs text-stone">{s.parseStatus === "parsed" ? "No topics found in this section." : "Topics appear once parsing finishes."}</p>}
              </details>
            );
          })}
          {secPaged.pager}
          {d.legacyTopics.length > 0 && (
            <section className="card p-4">
              <p className="font-medium mb-2">Whole-document topics</p>
              <div className="flex flex-wrap gap-1.5">{d.legacyTopics.map((t) => <span key={t.title} className="text-xs rounded-full border border-line px-2 py-0.5">{t.title}</span>)}</div>
            </section>
          )}
          {!d.sections.length && !d.legacyTopics.length && <Empty title="No sections yet"><Link href={`/access/${id}?view=sections`} className="text-rust">Create sections →</Link></Empty>}
        </div>
      )}

      {tab === "Student access" && d.access.length > 0 && (d.classes.length > 0) && (
        <div className="flex flex-wrap gap-1 border-b border-line mb-3">
          {[
            { _id: "all", name: "All students", n: d.access.length },
            ...d.classes.map((c) => ({ _id: c._id, name: c.name, n: d.access.filter((a) => c.emails.includes(a.email)).length })),
            ...(d.access.some((a) => !d.classes.some((c) => c.emails.includes(a.email))) ? [{ _id: "direct", name: "Direct shares", n: d.access.filter((a) => !d.classes.some((c) => c.emails.includes(a.email))).length }] : []),
          ].map((t) => (
            <button key={t._id} onClick={() => setAccTab(t._id)}
              className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer ${accTab === t._id ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
              {t._id !== "all" && t._id !== "direct" && <School size={13} />}{t.name}<span className="font-label text-[10px] opacity-70">{t.n}</span>
            </button>
          ))}
        </div>
      )}
      {tab === "Student access" && (
        d.access.length ? (
          <section className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-stone text-left border-b border-line"><th className="font-medium px-4 py-3">Student</th><th className="font-medium px-4 py-3">Classes</th><th className="font-medium px-4 py-3">Sections open</th></tr></thead>
              <tbody>
                {d.access.filter((a) => accTab === "all" ? true : accTab === "direct" ? !d.classes.some((c) => c.emails.includes(a.email)) : d.classes.find((c) => c._id === accTab)?.emails.includes(a.email)).map((a) => {
                  const classes = d.classes.filter((c) => c.emails.includes(a.email));
                  return (
                    <tr key={a.email} className="border-t border-line first:border-t-0">
                      <td className="px-4 py-3"><Link href={`/teacher/students/${encodeURIComponent(a.email)}`} className="hover:text-rust">{a.email}</Link></td>
                      <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{classes.length ? classes.map((c) => <span key={c._id} className="text-[11px] rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2 py-0.5">{c.name}</span>) : <span className="text-[11px] text-stone">Direct share</span>}</div></td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {a.sections.map((s) => {
                            const sec = d.sections.find((x) => x._id === s.sectionId);
                            return <span key={s.sectionId} className="text-[11px] rounded-full bg-paper px-2 py-0.5">{sec?.title || "Section"} · <span className="text-stone">{MODE_LABEL[s.mode]}</span></span>;
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : <Empty title="No student has access yet">Assign this doc to a classroom in the first tab.</Empty>
      )}
    </div>
  );
}
