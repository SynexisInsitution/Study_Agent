"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { UserPlus, Trash2, FileText, Search, Download, Archive, ArchiveRestore, UsersRound, Link2, Check, Upload, ClipboardList, Plus, Megaphone, FilePen, Mic, CalendarDays, Info } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import api from "@/lib/axios/api";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { openCreateAssignment } from "@/components/teacher/CreateAssignmentModal";
import { openCreateHomework } from "@/components/teacher/CreateHomeworkModal";
import { openUploadDoc } from "@/components/teacher/UploadDocModal";
import ClassStream from "@/components/teacher/ClassStream";
import { PipelineStrip, fetchPipeline, type Pipeline } from "@/components/teacher/ClassPipeline";

/** Stream "+ Create" menu: announcement, assignment or viva for this class. */
function CreateMenu({ classId }: { classId: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    setTimeout(() => document.addEventListener("click", close, { once: true }), 0);
    return () => document.removeEventListener("click", close);
  }, [open]);
  const items = [
    { label: "Announcement", sub: "Post to the class stream", I: Megaphone, run: () => window.dispatchEvent(new Event("focus-announce")) },
    { label: "Assignment", sub: "Questions · students upload answers", I: FilePen, run: () => openCreateHomework({ classId }) },
    { label: "Viva", sub: "Spoken test on a doc topic", I: Mic, run: () => openCreateAssignment({ classId }) },
    { label: "Event", sub: "Test, lab, lecture — on the calendar", I: CalendarDays, run: () => window.dispatchEvent(new CustomEvent("open-create-event", { detail: {} })) },
  ];
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className={btn.primary}><Plus size={16} /> Create</button>
      {open && (
        <div className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-1.5 w-64 max-w-[calc(100vw-2.5rem)] card p-1.5 shadow-lg animate-[popIn_.12s_ease]">
          {items.map(({ label, sub, I, run }) => (
            <button key={label} onClick={run} className="w-full text-left rounded-md px-3 py-2.5 flex items-center gap-3 hover:bg-paper cursor-pointer">
              <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0"><I size={15} /></span>
              <span><span className="block text-sm font-medium">{label}</span><span className="block text-[11px] text-stone">{sub}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
import { ClassOverviewTab, ClassAssignmentsTab, ClassUsageTab, ClassResultsTab, STATUS, Avatar, ago as agoShort, type ClassOverview } from "@/components/teacher/ClassAnalytics";
import {
  classroomApi, parseMembers, notifyClassroomsChanged,
  type Classroom, type Doc, PageHeader, Stat, Empty, btn, input, errMsg,
} from "@/components/teacher/classrooms";
import { ROUNDS_ENABLED } from "@/lib/features";

const TABS = ["Overview", "Stream", "Students", "Docs", "Usage", "Results", "Settings"] as const;
type Tab = (typeof TABS)[number];

export default function ClassroomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = useState<Classroom | null>(null);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [tdocs, setTdocs] = useState<TeacherDoc[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<Tab>("tab", "Overview");
  const [stats, setStats] = useState<ClassOverview | null>(null);
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);

  const load = useCallback(() => {
    classroomApi.get(id).then(setC).catch((e) => setError(errMsg(e, "Couldn't load classroom")));
    classroomApi.docs().then(setDocs).catch(() => setDocs([]));
    api.get("/api/teacher/docs").then((r) => setTdocs(r.data.docs || [])).catch(() => setTdocs([]));
    api.get(`/api/teacher/classrooms/${id}/overview`).then((r) => setStats(r.data)).catch(() => setStats(null));
    if (ROUNDS_ENABLED) fetchPipeline(id).then(setPipeline).catch(() => setPipeline(null));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener("synexis:assignments-changed", load);
    window.addEventListener("synexis:docs-changed", load);
    return () => {
      window.removeEventListener("synexis:assignments-changed", load);
      window.removeEventListener("synexis:docs-changed", load);
    };
  }, [load]);

  // Docs shared with at least one student of this class
  const classDocs = useMemo(() => {
    if (!c || !docs) return [];
    const emails = new Set(c.members.map((m) => m.email));
    return docs
      .map((d) => ({ ...d, reach: (d.assignedTo || []).filter((e) => emails.has(e.toLowerCase())).length }))
      .filter((d) => d.reach > 0)
      .sort((a, b) => b.reach - a.reach);
  }, [c, docs]);

  const save = async (patch: Parameters<typeof classroomApi.update>[1] & { archived?: boolean }) => {
    const { archived, ...rest } = patch;
    const updated = archived !== undefined ? await classroomApi.setArchived(id, archived) : await classroomApi.update(id, rest);
    setC(updated);
    notifyClassroomsChanged();
  };

  if (error) return <div className="w-full px-5 lg:px-7 py-5"><p role="alert" className="border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!c) return <div className="py-24 flex justify-center"><Loader size={44} /></div>;

  return (
    <div className="w-full px-5 lg:px-7 py-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: c.name }]}
        title={c.name}
        sub={c.description || undefined}
        actions={
          tab === "Students" && !c.batchId ? (
            <button onClick={() => window.dispatchEvent(new Event("open-class-groups"))} className={btn.primary}><UsersRound size={16} /> Edit batches</button>
          ) : tab === "Docs" ? (
            <button onClick={() => window.dispatchEvent(new Event("open-class-docs"))} className={btn.primary}><FileText size={16} /> Add docs</button>
          ) : tab === "Stream" ? (
            <CreateMenu classId={c._id} />
          ) : null
        }
      />

      {c.archived && (
        <div className="mt-4 rounded-xl border border-[#d9a441]/50 bg-[#d9a441]/10 px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
          <Archive size={16} className="text-[#8a6417]" />
          <span className="flex-1">Archived{c.archivedAt ? ` on ${new Date(c.archivedAt).toLocaleDateString()}` : ""}. This class and its students are hidden from your dashboard.</span>
          <button onClick={() => save({ archived: false })} className={btn.ghost}><ArchiveRestore size={15} /> Restore</button>
        </div>
      )}

      {ROUNDS_ENABLED && pipeline && <PipelineStrip p={pipeline} />}

      <div role="tablist" className="mt-5 flex gap-1 border-b border-line overflow-x-auto overflow-y-hidden pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.filter((t) => !(c.batchId && t === "Settings")).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`font-label text-sm px-4 py-3 -mb-px border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
              tab === t ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"
            }`}>
            {t}{t === "Students" ? ` (${c.members.length})` : t === "Docs" && tdocs ? ` (${tdocs.filter((d) => d.classes.some((x) => x._id === c._id)).length})` : ""}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "Overview" && (stats ? <ClassOverviewTab d={stats} /> : <div className="py-16 flex justify-center"><Loader size={40} /></div>)}
        {tab === "Students" && <Students c={c} save={save} stats={stats} reload={load} />}
        {tab === "Docs" && <Docs classId={c._id} all={tdocs} direct={docs === null ? null : classDocs} size={c.members.length} reload={load} />}
        {tab === "Stream" && <ClassStream classId={c._id} className={c.name} vivas={stats?.assignments || []} />}
        {tab === "Usage" && (stats ? <ClassUsageTab d={stats} /> : <div className="py-16 flex justify-center"><Loader size={40} /></div>)}
        {tab === "Results" && (stats ? <ClassResultsTab d={stats} className={c.name} classId={c._id} pipeline={pipeline}
          onPromoted={() => { load(); notifyClassroomsChanged(); }} /> : <div className="py-16 flex justify-center"><Loader size={40} /></div>)}
        {tab === "Settings" && <SettingsTab c={c} save={save} onDeleted={() => { notifyClassroomsChanged(); router.push("/teacher/classrooms"); }} />}
      </div>
    </div>
  );
}

function Students({ c, save, stats, reload }: { c: Classroom; save: (p: { members: Classroom["members"] }) => Promise<void>; stats: ClassOverview | null; reload: () => void }) {
  const statOf = (e: string) => stats?.students.find((x) => x.email === e);
  const [text, setText] = useState("");
  const [q, setQ] = useUrlState<string>("q", "");
  const [statusFilter, setStatusFilter] = useUrlState<"all" | "on_track" | "struggling" | "needs_attention" | "inactive" | "never_active" | "not_tested">("status", "all");
  const [groupFilter, setGroupFilter] = useUrlState<string>("group", "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const parsed = parseMembers(text);

  const add = async () => {
    if (parsed.invalid.length) return setMsg(`Invalid: ${parsed.invalid.join(", ")}`);
    const existing = new Set(c.members.map((m) => m.email));
    const fresh = parsed.members.filter((m) => !existing.has(m.email));
    if (!fresh.length) return setMsg("All of these are already in the class.");
    setBusy(true); setMsg("");
    try { await save({ members: [...c.members, ...fresh] }); setText(""); setMsg(`Added ${fresh.length} student${fresh.length > 1 ? "s" : ""}.`); }
    catch (e) { setMsg(errMsg(e, "Couldn't add students")); }
    finally { setBusy(false); }
  };

  const [confirm, dialog] = useConfirm();
  const remove = (email: string) =>
    confirm({
      title: "Remove student from class?",
      message: <><b className="text-char">{email}</b> will be removed from <b className="text-char">{c.name}</b>. Their account, chats and viva history are kept.</>,
      confirmLabel: "Remove student", tone: "danger", icon: "delete",
      onConfirm: () => save({ members: c.members.filter((m) => m.email !== email) }),
    });

  const exportCsv = () => {
    const rows = [["name", "email"], ...c.members.map((m) => [m.name, m.email])];
    const blob = new Blob([rows.map((r) => r.map((v) => `"${(v || "").replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${c.name}-students.csv`; a.click();
  };

  // email → linked groups that contain this student
  const [groupOf, setGroupOf] = useState<Record<string, { _id: string; name: string }[]>>({});
  useEffect(() => {
    const ids = c.linkedGroups || [];
    if (!ids.length) { setGroupOf({}); return; }
    Promise.all(ids.map((gid) => classroomApi.get(gid).catch(() => null))).then((gs) => {
      const map: Record<string, { _id: string; name: string }[]> = {};
      gs.forEach((g) => g?.members.forEach((m) => (map[m.email] ||= []).push({ _id: g._id, name: g.name })));
      setGroupOf(map);
    });
  }, [c.linkedGroups, c.members.length]);

  const matchStatus = (email: string, f: typeof statusFilter) => {
    if (f === "all") return true;
    const st = statOf(email)?.status;
    if (f === "needs_attention") return st === "struggling" || st === "inactive" || st === "never_active";
    return st === f;
  };

  const linkedGroups = useMemo(() => {
    const map = new Map<string, string>();
    Object.values(groupOf).forEach((gs) => gs.forEach((g) => map.set(g._id, g.name)));
    return [...map.entries()].map(([_id, name]) => ({ _id, name }));
  }, [groupOf]);

  const filterOpts: { id: typeof statusFilter; label: string; tip: string }[] = [
    { id: "all", label: "All", tip: "All students in this classroom" },
    { id: "on_track", label: "On track", tip: "Active within 14 days and avg score ≥ 50%" },
    { id: "struggling", label: "Struggling", tip: "Average viva score is below 50%" },
    { id: "needs_attention", label: "Needs attention", tip: "Students who are struggling (<50%), inactive (14+ days), or never active" },
    { id: "inactive", label: "Inactive 14+ days", tip: "No viva or chat activity in the last 14+ days" },
    { id: "never_active", label: "Never active", tip: "Has not started any viva or AI chat yet" },
    { id: "not_tested", label: "Not tested", tip: "Active in chats, but no graded viva yet" },
  ];

  const statusReasons = (st: NonNullable<ReturnType<typeof statOf>>) => {
    const list: { tag: string; detail: string }[] = [];
    if (st.status === "struggling") list.push({ tag: "Struggling", detail: `Avg score is ${st.avgScore}% (below 50%)` });
    else if (st.status === "never_active") list.push({ tag: "Never active", detail: "Never started a viva or AI chat" });
    else if (st.status === "inactive") list.push({ tag: "Inactive 14+ days", detail: "No activity in the last 14+ days" });
    else if (st.status === "not_tested") list.push({ tag: "Not tested", detail: "Active in chats, no graded viva yet" });
    else list.push({ tag: "On track", detail: `Active within 14 days · ${st.avgScore}% avg` });

    if (st.status === "struggling" || st.status === "inactive" || st.status === "never_active") {
      list.push({ tag: "Needs attention", detail: "Flagged for teacher follow-up" });
    }
    if ((st.integrityFlags || 0) > 0) {
      list.push({ tag: `${st.integrityFlags} integrity flag${st.integrityFlags === 1 ? "" : "s"}`, detail: "Tab switches or fullscreen exits recorded" });
    }
    return list;
  };

  const shown = c.members.filter((m) => {
    if (!`${m.name} ${m.email}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (!matchStatus(m.email, statusFilter)) return false;
    if (groupFilter && !(groupOf[m.email] || []).some((g) => g._id === groupFilter)) return false;
    return true;
  });

  return (
    <div>
      {dialog}
      <div className="card min-w-0 overflow-hidden">
        <div className="p-4 space-y-3 border-b border-line">
          <div className="flex flex-wrap gap-1.5">
            {filterOpts.map((opt) => {
              const cnt = c.members.filter((m) => matchStatus(m.email, opt.id)).length;
              const on = statusFilter === opt.id;
              return (
                <div key={opt.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`font-label text-xs px-3 py-1.5 rounded-full border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      on ? "bg-char text-paper-2 border-char" : "bg-paper border-line text-stone hover:text-char hover:border-char/40"
                    }`}
                  >
                    <span>{opt.label} · {cnt}</span>
                    <Info size={12} className="opacity-70" />
                  </button>
                  <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition pointer-events-none absolute left-0 top-full mt-1.5 z-30 w-56 rounded-lg border border-line bg-paper-2 p-2.5 text-[11px] text-char shadow-lg">
                    {opt.tip}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <label className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 w-full sm:w-72 focus-within:border-rust">
                <Search size={14} className="text-stone" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students…" className="bg-transparent outline-none text-sm w-full" />
              </label>
              {linkedGroups.length > 0 && (
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer"
                >
                  <option value="">All batches</option>
                  {linkedGroups.map((g) => (
                    <option key={g._id} value={g._id}>{g.name}</option>
                  ))}
                </select>
              )}
              <span className="text-xs text-stone font-label">{shown.length} shown</span>
            </div>
            <button onClick={exportCsv} disabled={!c.members.length} className={btn.ghost}><Download size={14} /> Export CSV</button>
          </div>
        </div>
        <div className="overflow-x-auto lg:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <table className="w-full text-sm [&_th]:whitespace-nowrap">
          <thead className="bg-paper/60">
            <tr className="font-label text-[11px] uppercase tracking-[0.06em] text-stone text-left">
              <th className="font-normal px-3 py-3">Student</th>
              <th className="font-normal px-3 py-3 hidden 2xl:table-cell">Email</th>
              <th className="font-normal px-3 py-3">Batch</th>
              <th className="font-normal px-3 py-3 hidden sm:table-cell">Avg score</th>
              <th className="font-normal px-3 py-3 hidden lg:table-cell">Coverage</th>
              <th className="font-normal px-3 py-3 hidden xl:table-cell">Vivas · chats</th>
              <th className="font-normal px-3 py-3 hidden md:table-cell">Last active</th>
              <th className="font-normal px-3 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m, idx) => (
              <tr key={m.email} className="border-t border-line">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar s={{ name: m.name, email: m.email, picture: statOf(m.email)?.picture }} />
                    <div className="min-w-0">
                      <Link href={`/teacher/students/${encodeURIComponent(m.email)}`} className="truncate block hover:text-rust hover:underline underline-offset-4">
                        {m.name || statOf(m.email)?.name || (statOf(m.email)?.joined || statOf(m.email)?.lastActive ? m.email.split("@")[0] : <span className="text-stone">Not signed in yet</span>)}
                      </Link>
                      <p className="text-xs text-stone truncate 2xl:hidden">{m.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3 text-stone hidden 2xl:table-cell">{m.email}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(groupOf[m.email] || []).map((g) => (
                      <Link key={g._id} href={`/teacher/students/groups/${g._id}`} className="text-[11px] rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] px-2 py-0.5 whitespace-nowrap hover:bg-[#6b5ca5]/20">{g.name}</Link>
                    ))}
                    {!groupOf[m.email]?.length && <span className="text-[11px] text-stone">Added directly</span>}
                  </div>
                </td>
                {(() => { const st = statOf(m.email); return (<>
                <td className={`px-3 py-3 font-label hidden sm:table-cell ${st?.avgScore != null && st.avgScore < 50 ? "text-rust" : ""}`}>{st?.avgScore == null ? "—" : `${st.avgScore}%`}{st?.rank ? <span className="text-stone text-[11px]"> #{st.rank}</span> : null}</td>
                <td className="px-3 py-3 hidden lg:table-cell">
                  <div className="flex items-center gap-2"><div className="w-16 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-[#2f6f6a]" style={{ width: `${st?.coverage ?? 0}%` }} /></div><span className="font-label text-xs text-stone">{st ? `${st.testedTopics}/${st.openTopics}` : "—"}</span></div>
                </td>
                <td className="px-3 py-3 font-label text-xs text-stone hidden xl:table-cell">{st ? `${st.vivas} · ${st.chats}` : "—"}</td>
                <td className="px-3 py-3 text-xs text-stone hidden md:table-cell whitespace-nowrap">{st ? agoShort(st.lastActive) : "—"}</td>
                <td className="px-3 py-3">
                  {st && (() => {
                    const reasons = statusReasons(st);
                    const extra = reasons.length - 1;
                    return (
                      <div className="relative inline-flex items-center gap-1.5 group">
                        <span className={`text-[11px] font-label px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS[st.status].cls}`}>
                          {STATUS[st.status].label}
                        </span>
                        {extra > 0 && (
                          <span className="text-[10px] font-label px-1.5 py-0.5 rounded-full bg-paper border border-line text-stone whitespace-nowrap">
                            +{extra}
                          </span>
                        )}
                        <Info size={13} className="text-stone hover:text-char cursor-help shrink-0" />
                        <div className={`invisible opacity-0 group-hover:visible group-hover:opacity-100 transition pointer-events-none absolute right-0 ${idx < 2 ? "top-full mt-1.5" : "bottom-full mb-1.5"} z-30 w-64 rounded-lg border border-line bg-paper-2 p-3 text-xs shadow-lg space-y-1.5`}>
                          {reasons.map((r, i) => (
                            <div key={i}>
                              <p className="font-semibold text-char">{r.tag}</p>
                              <p className="text-[11px] text-stone">{r.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </td>
                </>); })()}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-stone">{c.members.length ? "No match." : "No students yet. Use Edit batches to link a batch."}</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <GroupsModal c={c} reload={reload} />
    </div>
  );
}

/** "Add students" modal — groups linked to this class + assign another group. */
function GroupsModal({ c, reload }: { c: Classroom; reload: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const o = () => setOpen(true);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("open-class-groups", o);
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("open-class-groups", o); window.removeEventListener("keydown", k); };
  }, []);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="relative w-full max-w-lg animate-[popIn_.18s_ease]">
        <button onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 z-10 p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer">✕</button>
        <GroupsCard c={c} reload={reload} />
      </div>
    </div>
  );
}

/** Student groups: link one to add all its members (kept in sync), unlink to stop syncing. */
function GroupsCard({ c, reload }: { c: Classroom; reload: () => void }) {
  const [groups, setGroups] = useState<{ _id: string; name: string; memberCount: number; description?: string }[] | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [confirm, dialog] = useConfirm();
  useEffect(() => { classroomApi.groups().then(setGroups).catch(() => setGroups([])); }, []);
  const linked = new Set(c.linkedGroups || []);

  const link = async (g: { _id: string; name: string }) => {
    setBusy(g._id); setMsg("");
    try { const r = await classroomApi.link(c._id, [g._id]); setMsg(`Linked ${g.name} · ${r.added} new student${r.added === 1 ? "" : "s"} invited.`); notifyClassroomsChanged(); reload(); }
    catch (e) { setMsg(errMsg(e, "Couldn't link group")); } finally { setBusy(""); }
  };
  const unlink = (g: { _id: string; name: string }) => confirm({
    title: `Unlink ${g.name}?`, message: "Future changes to the batch stop syncing to this class. Students already in the class stay.",
    confirmLabel: "Unlink", tone: "warning", icon: "alert",
    onConfirm: async () => { await classroomApi.unlink(c._id, g._id, false); notifyClassroomsChanged(); reload(); },
  });

  const shown = (groups || []).filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(linked.has(b._id)) - Number(linked.has(a._id)));

  return (
    <div id="class-groups" className="card p-5 space-y-3 transition-shadow">
      {dialog}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><UsersRound size={16} className="text-[#6b5ca5]" /> Add students by batch</h3>
          <p className="text-xs text-stone mt-0.5">Linked batches stay in sync with this class. <Link href="/teacher/students/groups" className="text-rust hover:underline">Manage batches →</Link></p>
        </div>
      </div>
      {groups === null ? <div className="py-3 flex justify-center"><Loader size={20} /></div>
        : !groups.length ? <p className="text-sm text-stone">No batches yet. <Link href="/teacher/students/groups" className="text-rust">Create one →</Link></p>
        : (
          <>
            {groups.length > 5 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search groups…" className={`${input} !py-2 text-sm`} />}
            <ul className="divide-y divide-line max-h-72 overflow-y-auto -mx-1">
              {shown.map((g) => {
                const on = linked.has(g._id);
                return (
                  <li key={g._id} className="px-1 py-2.5 flex items-center gap-3 text-sm">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${on ? "bg-[#6b5ca5] text-white" : "bg-[#6b5ca5]/10 text-[#6b5ca5]"}`}>{on ? <Check size={14} /> : <UsersRound size={14} />}</span>
                    <Link href={`/teacher/students/groups/${g._id}`} className="min-w-0 flex-1 hover:text-rust">
                      <span className="block truncate font-medium">{g.name}</span>
                      <span className="block text-[11px] text-stone">{g.memberCount} students{on ? " · linked" : ""}</span>
                    </Link>
                    {on ? (
                      <button onClick={() => unlink(g)} className="text-xs text-stone hover:text-rust cursor-pointer">Unlink</button>
                    ) : (
                      <button onClick={() => link(g)} disabled={!!busy} className="font-label text-xs rounded-lg border border-line px-2.5 py-1.5 inline-flex items-center gap-1 hover:border-rust hover:text-rust cursor-pointer disabled:opacity-40">
                        {busy === g._id ? <Loader size={11} /> : <Link2 size={11} />} Add
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      {msg && <p className="text-xs text-stone">{msg}</p>}
    </div>
  );
}

type TeacherDoc = { _id: string; fileName: string; sections: number; pages: number | null; classes: { _id: string; name: string; sections: number }[] };

/** Docs assigned to this class (ClassDocAssignment), plus docs only shared directly with some of its students. */
function Docs({ classId, all, direct, size, reload }: { classId: string; all: TeacherDoc[] | null; direct: (Doc & { reach: number })[] | null; size: number; reload: () => void }) {
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const o = () => setOpen(true);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("open-class-docs", o); window.addEventListener("keydown", k);
    return () => { window.removeEventListener("open-class-docs", o); window.removeEventListener("keydown", k); };
  }, []);
  const [msg, setMsg] = useState("");
  const [confirmDoc, docDialog] = useConfirm();
  if (all === null) return <div className="py-16 flex justify-center"><Loader size={36} /></div>;

  // Remove a doc from this classroom (students in it lose access unless another class still gives it)
  const unassign = (d: { _id: string; fileName: string }) => confirmDoc({
    title: `Unassign “${d.fileName}”?`,
    message: <>Students in this classroom lose access to its sections, unless another of their classrooms still has them. The doc itself, its sections and past vivas are kept.</>,
    confirmLabel: "Unassign", tone: "danger", icon: "delete",
    onConfirm: async () => { await api.delete(`/api/teacher/docs/${d._id}/classes/${classId}`); reload(); },
  });

  const assigned = all.filter((d) => d.classes.some((x) => x._id === classId));
  const assignable = all.filter((d) => !assigned.includes(d) && d.sections > 0);
  const directOnly = (direct || []).filter((d) => !assigned.some((a) => a._id === d._id));

  const assign = async (fid: string) => {
    setBusy(fid); setMsg("");
    try {
      // every section, Chat access — server fills the list (no need to load the doc's sections here)
      await api.put(`/api/teacher/docs/${fid}/classes/${classId}`, { allSections: true });
      reload();
    } catch (e) { setMsg(errMsg(e, "Couldn't assign")); } finally { setBusy(""); }
  };

  const row = (d: { _id: string; fileName: string }, sub: React.ReactNode, actions: React.ReactNode) => (
    <div key={d._id} className="p-4 flex flex-wrap items-center gap-4 justify-between">
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-lg border border-line flex items-center justify-center text-rust shrink-0"><FileText size={16} /></span>
        <div className="min-w-0">
          <Link href={`/teacher/docs/${d._id}`} className="block truncate font-medium hover:text-rust">{d.fileName}</Link>
          <p className="text-xs text-stone">{sub}</p>
        </div>
      </div>
      <div className="flex gap-2">{actions}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="card w-full max-w-lg p-5 space-y-3 animate-[popIn_.18s_ease]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold flex items-center gap-2"><FileText size={16} className="text-rust" /> Add docs to this class</h3>
                <p className="text-xs text-stone mt-0.5">Students get every section; fine-tune on the doc page.</p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer">✕</button>
            </div>
            <ul className="divide-y divide-line max-h-80 overflow-y-auto -mx-1">
              {[...assigned, ...all.filter((d) => !assigned.includes(d))].map((d) => {
                const on = assigned.includes(d);
                return (
                  <li key={d._id} className="px-1 py-2.5 flex items-center gap-3 text-sm">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${on ? "bg-rust text-white" : "bg-rust/10 text-rust"}`}>{on ? <Check size={14} /> : <FileText size={14} />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{d.fileName}</span>
                      <span className="block text-[11px] text-stone">{d.sections ? `${d.sections} sections` : "No sections yet"}{on ? " · assigned" : ""}</span>
                    </span>
                    {on ? <span className="text-xs text-stone">Assigned</span> : (
                      <button onClick={() => assign(d._id)} disabled={!!busy} className="font-label text-xs rounded-lg border border-line px-2.5 py-1.5 inline-flex items-center gap-1 hover:border-rust hover:text-rust cursor-pointer disabled:opacity-40">
                        {busy === d._id ? <Loader size={11} /> : <Plus size={11} />} Assign
                      </button>
                    )}
                  </li>
                );
              })}
              {!all.length && <li className="py-4 text-sm text-stone">No docs yet.</li>}
            </ul>
            {msg && <p className="text-xs text-rust">{msg}</p>}
            <button type="button" onClick={() => { setOpen(false); openUploadDoc(classId, { stay: true }); }} className={`${btn.ghost} w-full justify-center`}><Upload size={14} /> Upload a new doc</button>
          </div>
        </div>
      )}

      {docDialog}
      {assigned.length ? (
        <div className="card divide-y divide-line">
          {assigned.map((d) => {
            const a = d.classes.find((x) => x._id === classId)!;
            return row(d, `${a.sections} of ${d.sections} sections open to all ${size} students`, <>
              <Link href={`/teacher/docs/${d._id}`} className={btn.ghost}>Open</Link>
              <Link href={`/access/${d._id}?view=sections`} className={btn.ghost}>Edit sections</Link>
              <button type="button" onClick={() => unassign(d)} className={btn.danger}>Unassign</button>
            </>);
          })}
        </div>
      ) : (
        <Empty title="No docs assigned to this class yet">Use <b>Add docs</b> to assign one. Students get every section; fine-tune per section on the doc page.</Empty>
      )}

      {directOnly.length > 0 && (
        <div className="card">
          <p className="px-4 pt-4 text-sm font-medium">Shared directly with some students <span className="text-stone font-normal text-xs">· not assigned to the class</span></p>
          <div className="divide-y divide-line">
            {directOnly.map((d) => row(d, `Shared with ${d.reach} of ${size} students individually`,
              <button onClick={() => assign(d._id)} disabled={!!busy} className={btn.primary}>{busy === d._id ? <Loader size={14} /> : null} Assign to class</button>))}
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsTab({ c, save, onDeleted }: { c: Classroom; save: (p: { name?: string; description?: string; archived?: boolean }) => Promise<void>; onDeleted: () => void }) {
  const [confirm, dialog] = useConfirm();
  const toggleArchive = () =>
    c.archived
      ? confirm({
          title: `Restore "${c.name}"?`,
          message: "The class and its students come back to your dashboard, lists and side panel.",
          confirmLabel: "Restore classroom", tone: "neutral", icon: "restore",
          onConfirm: () => save({ archived: false }),
        })
      : confirm({
          title: `Archive "${c.name}"?`,
          message: <>The class and its <b className="text-char">{c.members.length} students</b> will be hidden from your dashboard, lists and side panel. Nothing is deleted — restore it any time from <b className="text-char">Classrooms → Archived</b>.</>,
          confirmLabel: "Archive classroom", tone: "warning", icon: "archive",
          onConfirm: () => save({ archived: true }),
        });
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description || "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg("");
    try { await save({ name: name.trim(), description: description.trim() }); setMsg("Saved."); }
    catch (err) { setMsg(errMsg(err, "Couldn't save")); }
    finally { setBusy(false); }
  };

  const del = async () => {
    const ok = await confirm({
      title: `Delete "${c.name}" permanently?`,
      message: <>This removes the class and its roster of <b className="text-char">{c.members.length} students</b>. Docs, student accounts and viva history are kept. <b className="text-rust">This can&apos;t be undone</b> — archive instead if you might need it again.</>,
      confirmLabel: "Delete classroom", tone: "danger", icon: "delete",
      onConfirm: () => classroomApi.remove(c._id),
    });
    if (ok) onDeleted();
  };

  const dirty = name.trim() !== c.name || description.trim() !== (c.description || "");
  const label = "block text-xs font-medium text-stone mb-1.5";

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
      {dialog}
      <form onSubmit={submit} className="card overflow-hidden">
        <header className="px-6 py-4 border-b border-line">
          <h3 className="font-semibold">Classroom details</h3>
          <p className="text-xs text-stone mt-0.5">Shown to students on their class page.</p>
        </header>
        <div className="p-6 space-y-4">
          <label className="block">
            <span className={label}>Classroom name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={input} />
          </label>
          <label className="block">
            <span className={label}>Description</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3}
              placeholder="Subject, term, anything students should know" className={`${input} resize-none`} />
            <span className="block text-[11px] text-stone text-right mt-1">{description.length}/500</span>
          </label>
        </div>
        {(dirty || msg) && <footer className="px-6 py-3 border-t border-line bg-paper/60 flex items-center justify-end gap-3 animate-[fadeIn_.15s_ease]">
          {msg && <span className="text-sm text-stone mr-auto">{msg}</span>}
          <button type="button" disabled={!dirty || busy} onClick={() => { setName(c.name); setDescription(c.description || ""); setMsg(""); }} className={btn.ghost}>Reset</button>
          <button disabled={!name.trim() || !dirty || busy} className={btn.primary}>Save changes</button>
        </footer>}
      </form>

      <section className="card overflow-hidden">
        <header className="px-6 py-4 border-b border-line">
          <h3 className="font-semibold">Manage classroom</h3>
          <p className="text-xs text-stone mt-0.5">End-of-term and removal options.</p>
        </header>
        <div className="divide-y divide-line">
          <div className="px-6 py-5 flex flex-wrap items-center gap-4">
            <span className="w-10 h-10 rounded-lg bg-[#d9a441]/15 text-[#8a6417] flex items-center justify-center shrink-0">
              {c.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
            </span>
            <div className="flex-1 min-w-[200px]">
              <p className="font-medium text-sm">{c.archived ? "Restore classroom" : "Archive classroom"}</p>
              <p className="text-xs text-stone mt-0.5">
                {c.archived ? "Bring it back to your dashboard, lists and panel." : "Hide it and its students from your dashboard. Nothing is deleted."}
              </p>
            </div>
            <button onClick={toggleArchive} className={btn.ghost}>{c.archived ? "Restore" : "Archive"}</button>
          </div>
          <div className="px-6 py-5 flex flex-wrap items-center gap-4">
            <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0"><Trash2 size={18} /></span>
            <div className="flex-1 min-w-[200px]">
              <p className="font-medium text-sm text-rust">Delete classroom</p>
              <p className="text-xs text-stone mt-0.5">Permanently removes the class and roster. Docs and student accounts stay.</p>
            </div>
            <button onClick={del} className={btn.danger}>Delete</button>
          </div>
        </div>
      </section>
    </div>
  );
}

