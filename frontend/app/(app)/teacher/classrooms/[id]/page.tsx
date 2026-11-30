"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { UserPlus, Trash2, FileText, Search, Download, Archive, ArchiveRestore, UsersRound, Link2, Check } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import api from "@/lib/axios/api";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { ClassOverviewTab, ClassAssignmentsTab, ClassUsageTab, STATUS, Avatar, ago as agoShort, type ClassOverview } from "@/components/teacher/ClassAnalytics";
import {
  classroomApi, parseMembers, notifyClassroomsChanged,
  type Classroom, type Doc, PageHeader, Stat, Empty, btn, input, errMsg,
} from "@/components/teacher/classrooms";

const TABS = ["Overview", "Students", "Docs", "Assignments", "Usage", "Settings"] as const;
type Tab = (typeof TABS)[number];

export default function ClassroomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = useState<Classroom | null>(null);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [tdocs, setTdocs] = useState<TeacherDoc[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("Overview");
  const [stats, setStats] = useState<ClassOverview | null>(null);

  const load = useCallback(() => {
    classroomApi.get(id).then(setC).catch((e) => setError(errMsg(e, "Couldn't load classroom")));
    classroomApi.docs().then(setDocs).catch(() => setDocs([]));
    api.get("/api/teacher/docs").then((r) => setTdocs(r.data.docs || [])).catch(() => setTdocs([]));
    api.get(`/api/teacher/classrooms/${id}/overview`).then((r) => setStats(r.data)).catch(() => setStats(null));
  }, [id]);
  useEffect(() => { load(); }, [load]);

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
        actions={<button onClick={() => setTab("Students")} className={btn.primary}><UserPlus size={16} /> Add students</button>}
      />

      {c.archived && (
        <div className="mt-4 rounded-xl border border-[#d9a441]/50 bg-[#d9a441]/10 px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
          <Archive size={16} className="text-[#8a6417]" />
          <span className="flex-1">Archived{c.archivedAt ? ` on ${new Date(c.archivedAt).toLocaleDateString()}` : ""}. This class and its students are hidden from your dashboard.</span>
          <button onClick={() => save({ archived: false })} className={btn.ghost}><ArchiveRestore size={15} /> Restore</button>
        </div>
      )}

      <div role="tablist" className="mt-5 flex gap-1 border-b border-line overflow-x-auto">
        {TABS.map((t) => (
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
        {tab === "Assignments" && (stats ? <ClassAssignmentsTab d={stats} /> : <div className="py-16 flex justify-center"><Loader size={40} /></div>)}
        {tab === "Usage" && (stats ? <ClassUsageTab d={stats} /> : <div className="py-16 flex justify-center"><Loader size={40} /></div>)}
        {tab === "Settings" && <SettingsTab c={c} save={save} onDeleted={() => { notifyClassroomsChanged(); router.push("/teacher/classrooms"); }} />}
      </div>
    </div>
  );
}

function Students({ c, save, stats, reload }: { c: Classroom; save: (p: { members: Classroom["members"] }) => Promise<void>; stats: ClassOverview | null; reload: () => void }) {
  const statOf = (e: string) => stats?.students.find((x) => x.email === e);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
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

  const shown = c.members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      {dialog}
      <div className="card">
        <div className="p-4 flex flex-wrap gap-3 items-center justify-between border-b border-line">
          <label className="flex items-center gap-2 border border-line bg-paper px-3 py-2 w-full sm:w-72 focus-within:border-rust">
            <Search size={14} className="text-stone" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students…" className="bg-transparent outline-none text-sm w-full" />
          </label>
          <button onClick={exportCsv} disabled={!c.members.length} className={btn.ghost}><Download size={14} /> Export CSV</button>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="font-label text-[11px] uppercase tracking-[0.15em] text-stone text-left">
              <th className="font-normal px-4 py-3">Student</th>
              <th className="font-normal px-4 py-3 hidden md:table-cell">Email</th>
              <th className="font-normal px-4 py-3 hidden sm:table-cell">Avg score</th>
              <th className="font-normal px-4 py-3 hidden lg:table-cell">Coverage</th>
              <th className="font-normal px-4 py-3 hidden lg:table-cell">Vivas · chats</th>
              <th className="font-normal px-4 py-3 hidden md:table-cell">Last active</th>
              <th className="font-normal px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.email} className="border-t border-line">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar s={{ name: m.name, email: m.email, picture: statOf(m.email)?.picture }} />
                    <div className="min-w-0">
                      <Link href={`/teacher/students/${encodeURIComponent(m.email)}`} className="truncate block hover:text-rust hover:underline underline-offset-4">{m.name || m.email}</Link>
                      <p className="text-xs text-stone truncate md:hidden">{m.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-stone hidden md:table-cell">{m.email}</td>
                {(() => { const st = statOf(m.email); return (<>
                <td className={`px-4 py-3 font-label hidden sm:table-cell ${st?.avgScore != null && st.avgScore < 50 ? "text-rust" : ""}`}>{st?.avgScore == null ? "—" : `${st.avgScore}%`}{st?.rank ? <span className="text-stone text-[11px]"> #{st.rank}</span> : null}</td>
                <td className="px-4 py-3 hidden lg:table-cell">
                  <div className="flex items-center gap-2"><div className="w-16 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-[#2f6f6a]" style={{ width: `${st?.coverage ?? 0}%` }} /></div><span className="font-label text-xs text-stone">{st ? `${st.testedTopics}/${st.openTopics}` : "—"}</span></div>
                </td>
                <td className="px-4 py-3 font-label text-xs text-stone hidden lg:table-cell">{st ? `${st.vivas} · ${st.chats}` : "—"}</td>
                <td className="px-4 py-3 text-xs text-stone hidden md:table-cell">{st ? agoShort(st.lastActive) : "—"}</td>
                <td className="px-4 py-3">{st && <span className={`text-[11px] font-label px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS[st.status].cls}`}>{STATUS[st.status].label}</span>}</td>
                </>); })()}
                <td className="px-4 py-3 text-right">
                  <button onClick={() => remove(m.email)} title="Remove from class" className="text-stone hover:text-rust cursor-pointer"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-stone">{c.members.length ? "No match." : "No students yet. Add some on the right."}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="space-y-4 lg:sticky lg:top-6">
      <GroupsCard c={c} reload={reload} />
      <div className="card p-5 space-y-3">
        <h3 className="font-semibold">Add individual students</h3>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={"Paste emails, one per line\nasha@college.edu\nRahul <rahul@college.edu>"} className={`${input} font-label`} />
        <p className="text-xs text-stone">{parsed.members.length} valid{parsed.invalid.length ? ` · ${parsed.invalid.length} invalid` : ""}</p>
        <button onClick={add} disabled={!parsed.members.length || busy} className={`${btn.primary} w-full justify-center`}>
          <UserPlus size={15} /> Add to class
        </button>
        {msg && <p className="text-sm text-rust">{msg}</p>}
      </div>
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
    title: `Unlink ${g.name}?`, message: "Future changes to the group stop syncing here. Remove its students from this class too?",
    confirmLabel: "Unlink & remove students", tone: "warning", icon: "alert",
    onConfirm: async () => { await classroomApi.unlink(c._id, g._id, true); notifyClassroomsChanged(); reload(); },
    alt: { label: "Unlink only", onClick: async () => { await classroomApi.unlink(c._id, g._id, false); reload(); } },
  });

  const shown = (groups || []).filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(linked.has(b._id)) - Number(linked.has(a._id)));

  return (
    <div className="card p-5 space-y-3">
      {dialog}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold flex items-center gap-2"><UsersRound size={16} className="text-[#6b5ca5]" /> Groups</h3>
        <Link href="/teacher/students/groups" className="text-xs text-stone hover:text-rust">Manage →</Link>
      </div>
      {groups === null ? <div className="py-3 flex justify-center"><Loader size={20} /></div>
        : !groups.length ? <p className="text-sm text-stone">No groups yet. <Link href="/teacher/students/groups" className="text-rust">Create one →</Link></p>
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
  const [pick, setPick] = useState("");
  const [msg, setMsg] = useState("");
  if (all === null) return <div className="py-16 flex justify-center"><Loader size={36} /></div>;

  const assigned = all.filter((d) => d.classes.some((x) => x._id === classId));
  const assignable = all.filter((d) => !assigned.includes(d) && d.sections > 0);
  const directOnly = (direct || []).filter((d) => !assigned.some((a) => a._id === d._id));

  const assign = async (fid: string) => {
    setBusy(fid); setMsg("");
    try {
      const { data } = await api.get(`/api/teacher/docs/${fid}`);
      const sections = (data.sections || []).map((x: { _id: string }) => ({ sectionId: x._id, mode: "assign" }));
      if (!sections.length) throw new Error("Split this doc into sections first");
      await api.put(`/api/teacher/docs/${fid}/classes/${classId}`, { sections });
      setPick(""); reload();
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
      <div className="card p-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium mr-auto">Assigned to this class ({assigned.length})</span>
        {assignable.length > 0 ? (
          <>
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="rounded-lg border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer max-w-xs">
              <option value="">Assign a doc…</option>
              {assignable.map((d) => <option key={d._id} value={d._id}>{d.fileName} · {d.sections} sections</option>)}
            </select>
            <button onClick={() => assign(pick)} disabled={!pick || !!busy} className={btn.primary}>{busy === pick && pick ? <Loader size={14} /> : <FileText size={14} />} Assign</button>
          </>
        ) : <Link href="/teacher/docs/upload" className={btn.ghost}>Upload a doc</Link>}
      </div>
      {msg && <p className="text-sm text-rust">{msg}</p>}

      {assigned.length ? (
        <div className="card divide-y divide-line">
          {assigned.map((d) => {
            const a = d.classes.find((x) => x._id === classId)!;
            return row(d, `${a.sections} of ${d.sections} sections open to all ${size} students`, <>
              <Link href={`/dashboard/${d._id}`} className={btn.ghost}>Open</Link>
              <Link href={`/teacher/docs/${d._id}`} className={btn.ghost}>Edit sections</Link>
            </>);
          })}
        </div>
      ) : (
        <Empty title="No docs assigned to this class yet">Pick one from <b>Assign a doc…</b> above. Students get every section; fine-tune per section on the doc page.</Empty>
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
        <footer className="px-6 py-3 border-t border-line bg-paper/60 flex items-center justify-end gap-3">
          {msg && <span className="text-sm text-stone mr-auto">{msg}</span>}
          <button type="button" disabled={!dirty || busy} onClick={() => { setName(c.name); setDescription(c.description || ""); setMsg(""); }} className={btn.ghost}>Reset</button>
          <button disabled={!name.trim() || !dirty || busy} className={btn.primary}>Save changes</button>
        </footer>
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

