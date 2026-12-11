"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileText, Layers, Users, School, Settings2, ExternalLink, ChevronRight, Loader2, Check, Plus, Search } from "lucide-react";
import api from "@/lib/axios/api";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { PageHeader, Empty, btn, errMsg } from "@/components/teacher/classrooms";
import { DocStatus } from "@/components/teacher/DocsLibrary";
import { useServerPage } from "@/components/ui/Pager";
import ClassSectionMatrix from "@/components/teacher/ClassSectionMatrix";
import { usePolling } from "@/lib/usePolling";
import Dropdown from "@/components/ui/Dropdown";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

type Mode = "assign" | "full" | "see";
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus: string; parseProgress?: number; topicCount?: number; topics: { title: string; summary: string; subtopics: string[] }[] };
type ClassA = { _id: string; name: string; archived: boolean; students: number; emails: string[]; sections: { sectionId: string; mode: Mode }[] };
type Data = {
  doc: { _id: string; fileName: string; uploadedAt: string; fileSize?: number; pages: number | null; students: number };
  sectionStats: { total: number; parsed: number; parsing: number; failed: number; topics: number };
  legacyTopics: { title: string; summary: string }[];
  classes: ClassA[];
  classrooms: { _id: string; name: string; students: number }[];
  accessCount: number;
};

const TABS = ["Assigned classrooms", "Sections & topics", "Student access"] as const;

export default function DocPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<(typeof TABS)[number]>("tab", "Assigned classrooms");
  // draft: classId -> sectionId -> mode | undefined

  // Give / take away one section for one class (the class keeps its other sections)
  const [toggling, setToggling] = useState("");
  const [targetCls, setTargetCls] = useState("");
  const [secTab, setSecTab] = useUrlState<string>("sections", "");
  const [accTab, setAccTab] = useUrlState<string>("access", "all"); // Student access: "all", "direct" or a classroom id
  useEffect(() => {
    if (d?.classrooms?.length && !targetCls) {
      setTargetCls(d.classrooms[0]._id);
    }
  }, [d?.classrooms, targetCls]);

  const addSectionToClassroom = async (classId: string, sectionIds: string[]) => {
    if (!classId || !sectionIds.length) return;
    setToggling(`add:${classId}:${sectionIds[0]}`);
    try {
      const existing = d?.classes.find((c) => c._id === classId)?.sections || [];
      const existingIds = new Set(existing.map((x) => x.sectionId));
      const allSecs = secPaged.items || [];
      const toAdd = sectionIds
        .filter((sid) => !existingIds.has(sid))
        .map((sid) => {
          const sec = allSecs.find((x) => x._id === sid);
          return { sectionId: sid, mode: (sec?.parseStatus === "parsed" ? "assign" : "see") as Mode };
        });
      await api.put(`/api/teacher/docs/${id}/classes/${classId}`, { sections: [...existing, ...toAdd] });
      setSecTab(classId);
      load();
    } finally {
      setToggling("");
    }
  };

  useEffect(() => {
    if (!d?.classes?.length) return;
    if (!secTab || secTab === "all" || !d.classes.some((c) => c._id === secTab)) {
      setSecTab(d.classes[0]._id);
    }
  }, [d?.classes, secTab, setSecTab]);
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
    // sections=0: no section list — only sectionStats; the Sections tab pages through /sections itself
    api.get(`/api/teacher/docs/${id}`, { params: { sections: "0" } }).then((r) => {
      setD(r.data);
      setDTick((t) => t + 1);
          }).catch((e) => setError(errMsg(e, "Couldn't load doc")));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Sections & topics tab: GET /api/teacher/docs/:id/sections?page&limit=20&topics=1[&classId]
  const [dTick, setDTick] = useState(0);
  const secPaged = useServerPage(async (page) => {
    if (tab !== "Sections & topics") return { items: [] as Section[] };
    if (d?.classes?.length && (!secTab || secTab === "all")) return { items: [] as Section[] };
    const { data } = await api.get(`/api/teacher/docs/${id}/sections`, { params: { page, limit: 20, topics: "1", ...(secTab && secTab !== "all" ? { classId: secTab } : {}) } });
    return { items: data.sections as Section[], pagination: data.pagination };
  }, [id, secTab, dTick, tab, d?.classes?.length]);

  // ── Student access tab: GET /api/teacher/docs/:id/access?page&limit=20&q&tab — search + infinite scroll ──
  type AccessRow = { email: string; name: string; classes: { _id: string; name: string }[]; sections: { sectionId: string; mode: Mode; title: string }[] };
  const [accQ, setAccQ] = useState("");
  const [accQd, setAccQd] = useState("");
  useEffect(() => { const t = setTimeout(() => setAccQd(accQ.trim()), 300); return () => clearTimeout(t); }, [accQ]);
  const [acc, setAcc] = useState<{ rows: AccessRow[]; page: number; pages: number; total: number; tabs: { _id: string; name: string; n: number }[]; loading: boolean }>({ rows: [], page: 0, pages: 1, total: 0, tabs: [], loading: false });
  const accKey = `${accQd}|${accTab}|${dTick}`;
  const loadAccess = useCallback(async (page: number) => {
    setAcc((a) => ({ ...a, loading: true }));
    try {
      const { data } = await api.get(`/api/teacher/docs/${id}/access`, { params: { page, limit: 20, q: accQd, tab: accTab } });
      setAcc((a) => ({ rows: page === 1 ? data.access : [...a.rows, ...data.access], page, pages: data.pagination.pages, total: data.pagination.total, tabs: data.tabs, loading: false }));
    } catch { setAcc((a) => ({ ...a, loading: false })); }
  }, [id, accQd, accTab]);
  useEffect(() => { if (tab === "Student access") loadAccess(1); }, [tab, accKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !acc.loading && acc.page < acc.pages) loadAccess(acc.page + 1); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [acc.loading, acc.page, acc.pages, loadAccess]);

  // poll while sections are parsing
  usePolling(load, 5000, !!d?.sectionStats.parsing);


  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) {
    return (
      <div className="w-full px-5 lg:px-8 py-6 space-y-5 animate-pulse" aria-label="Loading document">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="h-3 w-48 rounded bg-line/70" />
            <div className="h-8 w-80 max-w-full rounded-lg bg-line" />
            <div className="h-3 w-32 rounded bg-line/60" />
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-20 rounded-xl bg-line/70" />
            <div className="h-9 w-36 rounded-xl bg-line/70" />
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="h-3 w-20 rounded bg-line/70" />
                <div className="w-7 h-7 rounded-lg bg-line/60" />
              </div>
              <div className="h-8 w-14 rounded bg-line" />
              <div className="h-3 w-28 rounded bg-line/60" />
            </div>
          ))}
        </div>
        <div className="flex gap-5 border-b border-line pb-3">
          <div className="h-4 w-36 rounded bg-line" />
          <div className="h-4 w-32 rounded bg-line/70" />
          <div className="h-4 w-28 rounded bg-line/70" />
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-4 h-4 rounded bg-line/60 shrink-0" />
                <div className="h-4 w-64 max-w-full rounded bg-line" />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="h-4 w-14 rounded bg-line/60" />
                <div className="h-5 w-16 rounded-full bg-line/70" />
                <div className="h-5 w-14 rounded-full bg-line/60" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const totalTopics = d.sectionStats.topics + d.legacyTopics.length;
  const { parsing, parsed, failed, total: sectionTotal } = d.sectionStats;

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

      <AnimatedContent>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: "Sections",
              v: sectionTotal,
              icon: <Layers key="l" size={15} />,
              hint: parsing ? `${parsing} parsing…` : failed ? `${failed} failed` : `${parsed} ready`,
              onClick: () => setTab("Sections & topics"),
              detail: (
                <div className="space-y-1.5 text-xs">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-stone">Sections · {sectionTotal}</p>
                  <div className="flex justify-between text-stone"><span>Ready (parsed)</span><b className="text-char">{parsed}</b></div>
                  <div className="flex justify-between text-stone"><span>Unparsed</span><b className="text-char">{Math.max(0, sectionTotal - parsed - parsing - failed)}</b></div>
                  {parsing > 0 && <div className="flex justify-between text-stone"><span>Parsing now</span><b className="text-rust">{parsing}</b></div>}
                  <Link href={`/access/${id}?view=sections`} className="block pt-1.5 border-t border-line text-rust font-medium hover:underline">
                    Open Manage sections →
                  </Link>
                </div>
              ),
            },
            {
              label: "Topics",
              v: totalTopics,
              icon: <FileText key="f" size={15} />,
              hint: "extracted from sections",
              onClick: () => setTab("Sections & topics"),
              detail: (
                <div className="space-y-1.5 text-xs">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-stone">Topics · {totalTopics}</p>
                  <div className="flex justify-between text-stone"><span>From sections</span><b className="text-char">{d.sectionStats.topics}</b></div>
                  <div className="flex justify-between text-stone"><span>Whole-doc</span><b className="text-char">{d.legacyTopics.length}</b></div>
                  <p className="pt-1 border-t border-line text-[11px] text-stone">Click card to view Sections &amp; topics →</p>
                </div>
              ),
            },
            {
              label: "Classrooms",
              v: d.classes.length,
              icon: <School key="s" size={15} />,
              hint: `${d.classrooms.length - d.classes.filter((c) => !c.archived).length} more available`,
              onClick: () => setTab("Assigned classrooms"),
              detail: (
                <div className="space-y-1.5 text-xs">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-stone">Assigned · {d.classes.length}</p>
                  {d.classes.length ? (
                    <ul className="space-y-1">
                      {d.classes.map((c) => (
                        <li key={c._id}>
                          <Link href={`/teacher/classrooms/${c._id}`} className="flex items-center justify-between rounded-lg px-2 py-1 -mx-1 hover:bg-line/40">
                            <span className="font-medium text-char truncate">{c.name}</span>
                            <span className="text-[11px] text-stone shrink-0 ml-2">{c.sections.length} sec · {c.students} st</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-stone">No classrooms assigned yet.</p>
                  )}
                </div>
              ),
            },
            {
              label: "Students with access",
              v: d.doc.students,
              icon: <Users key="u" size={15} />,
              hint: "via classes & direct shares",
              onClick: () => setTab("Student access"),
              detail: (
                <div className="space-y-1.5 text-xs">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-stone">Access · {d.doc.students} students</p>
                  <div className="flex justify-between text-stone"><span>Active grants</span><b className="text-char">{d.accessCount}</b></div>
                  <div className="flex justify-between text-stone"><span>Assigned classes</span><b className="text-char">{d.classes.length}</b></div>
                  <p className="pt-1 border-t border-line text-[11px] text-stone">Click card to inspect Student access →</p>
                </div>
              ),
            },
          ].map((k) => (
            <div key={k.label} className="relative group/kpi hover:z-40 min-w-0">
              <button type="button" onClick={k.onClick} className="w-full text-left block group cursor-pointer">
                <SpotlightCard variant="surface" className="p-4 flex flex-col gap-2 transition-transform duration-200 group-hover:-translate-y-0.5">
                  <div className="flex items-center justify-between text-stone">
                    <span className="text-xs font-medium truncate group-hover:text-rust transition-colors">
                      {k.label} <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
                    </span>
                    <span className="w-8 h-8 rounded-xl border border-line bg-paper text-rust flex items-center justify-center shrink-0">{k.icon}</span>
                  </div>
                  <p className="font-semibold text-[26px] leading-none tracking-tight tabular-nums text-char mt-1">{k.v}</p>
                  <p className="text-[11px] text-stone truncate">{k.hint}</p>
                </SpotlightCard>
              </button>
              <div role="tooltip" className="invisible opacity-0 group-hover/kpi:visible group-hover/kpi:opacity-100 transition-all duration-150 absolute left-0 top-full z-50 pt-1.5 w-64">
                <div className="rounded-2xl border border-line popover-solid p-3 shadow-[0_18px_40px_rgba(9,9,11,0.14)]">
                  {k.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </AnimatedContent>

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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <DocStatus d={{ sections: sectionTotal, parsed, parsing, failed }} />
              <span className="text-xs text-stone">{totalTopics} topics extracted</span>
            </div>
            <Link
              href={`/access/${id}?view=sections${secTab ? `&class=${secTab}` : ""}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper-2 px-3 py-1.5 text-xs font-medium text-char hover:border-rust hover:text-rust transition-colors"
            >
              <Settings2 size={13} /> Import / manage sections →
            </Link>
          </div>
          {d.classes.length === 0 && d.classrooms.length > 0 && sectionTotal > 0 && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-char">Assign master sections directly to a classroom</p>
                <p className="text-xs text-stone">Pick a classroom and add individual sections below, or import all {secPaged.items?.length || sectionTotal} visible sections at once.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Dropdown
                  value={targetCls}
                  onChange={setTargetCls}
                  label="Select classroom"
                  align="right"
                  className="w-48"
                  options={d.classrooms.map((c) => ({
                    value: c._id,
                    label: c.name,
                    sub: `${c.students} students`,
                    icon: <School size={13} />,
                  }))}
                />
                <button
                  type="button"
                  disabled={!targetCls || !!toggling || !(secPaged.items || []).length}
                  onClick={() => addSectionToClassroom(targetCls, (secPaged.items || []).map((s) => s._id))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rust text-paper-2 px-3.5 py-2 text-xs font-medium hover:bg-rust-dark transition-colors disabled:opacity-40 cursor-pointer"
                >
                  {toggling.startsWith("add:") ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  Import all to class
                </button>
              </div>
            </div>
          )}
          {d.classes.length > 0 && (
            <div className="flex flex-wrap gap-1 border-b border-line">
              {d.classes.map((c) => (
                <button key={c._id} onClick={() => setSecTab(c._id)}
                  className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors ${secTab === c._id ? "border-rust text-rust font-medium" : "border-transparent text-stone hover:text-char"}`}>
                  <School size={13} />{c.name}<span className="font-label text-[10px] opacity-70">{c.sections.length}</span>
                </button>
              ))}
            </div>
          )}
          {d.classes.length > 0 && secTab && !d.classes.find((c) => c._id === secTab)?.sections.length && (
            <p className="text-sm text-stone">This classroom has no sections of this doc yet. Click <b className="text-char">Import / manage sections</b> above to add them.</p>
          )}
          {secPaged.items === null || (secPaged.loading && !(secPaged.items || []).length) ? (
            <div className="space-y-2.5 animate-pulse" aria-label="Loading sections">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="card p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-4 h-4 rounded bg-line/60 shrink-0" />
                    <div className="h-4 w-64 max-w-full rounded bg-line" />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="h-4 w-14 rounded bg-line/60" />
                    <div className="h-5 w-16 rounded-full bg-line/70" />
                    <div className="h-5 w-14 rounded-full bg-line/60" />
                  </div>
                </div>
              ))}
            </div>
          ) : (secPaged.items || []).map((s) => {
            const usedBy = d.classes.filter((c) => c.sections.some((x) => x.sectionId === s._id));
            return (
              <SpotlightCard key={s._id} variant="surface">
                <details className="group">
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
                    {!d.classes.length && (targetCls ? (
                      <button
                        type="button"
                        disabled={!!toggling}
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); addSectionToClassroom(targetCls, [s._id]); }}
                        className="text-[11px] rounded-full border border-line px-2.5 py-0.5 inline-flex items-center gap-1 text-char hover:border-rust hover:text-rust cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <Plus size={10} /> Add to {d.classrooms.find((c) => c._id === targetCls)?.name || "class"}
                      </button>
                    ) : <span className="text-[11px] text-stone">Create a classroom first</span>)}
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
              </SpotlightCard>
            );
          })}
          {secPaged.pager}
          {d.legacyTopics.length > 0 && (
            <section className="card p-4">
              <p className="font-medium mb-2">Whole-document topics</p>
              <div className="flex flex-wrap gap-1.5">{d.legacyTopics.map((t) => <span key={t.title} className="text-xs rounded-full border border-line px-2 py-0.5">{t.title}</span>)}</div>
            </section>
          )}
          {!sectionTotal && !d.legacyTopics.length && <Empty title="No sections yet"><Link href={`/access/${id}?view=sections`} className="text-rust">Create sections →</Link></Empty>}
        </div>
      )}

      {tab === "Student access" && (
        !d.accessCount ? <Empty title="No student has access yet">Assign this doc to a classroom in the first tab.</Empty> : (
          <>
            {acc.tabs.length > 1 && (
              <div className="flex flex-wrap gap-1 border-b border-line mb-3">
                {acc.tabs.map((t) => (
                  <button key={t._id} onClick={() => setAccTab(t._id)}
                    className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer ${accTab === t._id ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
                    {t._id !== "all" && t._id !== "direct" && <School size={13} />}{t.name}<span className="font-label text-[10px] opacity-70">{t.n}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-3 mb-3">
              <label className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 w-72 focus-within:border-rust">
                <Search size={13} className="text-stone" />
                <input value={accQ} onChange={(e) => setAccQ(e.target.value)} placeholder="Search name or email…" className="bg-transparent outline-none text-sm w-full" />
              </label>
              <span className="text-xs text-stone">{acc.total} student{acc.total === 1 ? "" : "s"}</span>
            </div>
            <SpotlightCard variant="surface" className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-stone text-left border-b border-line bg-paper/50">
                    <th className="font-medium px-4 py-3 w-16">#</th>
                    <th className="font-medium px-4 py-3">Student</th>
                    <th className="font-medium px-4 py-3">Email / ID</th>
                    <th className="font-medium px-4 py-3">Classes</th>
                    <th className="font-medium px-4 py-3 text-right">Sections open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {acc.rows.map((a, idx) => (
                    <tr key={a.email} className="hover:bg-paper/50 transition-colors">
                      <td className="px-4 py-3 font-label text-xs text-stone">
                        {String(idx + 1).padStart(2, "0")}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <Link href={`/teacher/students/${encodeURIComponent(a.email)}`} className="hover:text-rust transition-colors">
                          {a.name || a.email}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone font-label">{a.email}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {a.classes.length ? a.classes.map((c) => <span key={c._id} className="text-[11px] rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2 py-0.5">{c.name}</span>) : <span className="text-[11px] text-stone">Direct share</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-label text-xs rounded-full border border-line bg-paper px-2.5 py-0.5 text-stone">
                          {a.sections.length} {a.sections.length === 1 ? "section" : "sections"}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!acc.rows.length && !acc.loading && <tr><td colSpan={5} className="px-4 py-6 text-sm text-stone">No students match.</td></tr>}
                </tbody>
              </table>
              {/* infinite scroll: next page loads when this comes into view */}
              <div ref={sentinel} className="h-1" />
              {acc.loading && <div className="py-3 flex justify-center"><Loader2 size={16} className="animate-spin text-stone" /></div>}
              {!acc.loading && acc.page > 0 && acc.page >= acc.pages && acc.rows.length > 20 && <p className="py-3 text-center text-[11px] text-stone">All {acc.total} loaded</p>}
            </SpotlightCard>
          </>
        )
      )}
    </div>
  );
}
