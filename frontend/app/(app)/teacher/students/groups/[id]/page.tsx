"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { School, Link2, Trash2, Save, UsersRound, Search, Plus, X, UserPlus } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import BatchJoinCode from "@/components/teacher/BatchJoinCode";
import { classroomApi, type Classroom, type ClassroomSummary, PageHeader, btn, input, errMsg, notifyClassroomsChanged } from "@/components/teacher/classrooms";
import StudentPicker, { isBlocked, type PickedStudent } from "@/components/teacher/StudentPicker";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import Dropdown from "@/components/ui/Dropdown";

export default function GroupDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [g, setG] = useState<Classroom | null>(null);
  const [links, setLinks] = useState<{ _id: string; name: string; archived: boolean }[]>([]);
  const [classes, setClasses] = useState<ClassroomSummary[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [members, setMembers] = useState<PickedStudent[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState("");
  const [confirm, dialog] = useConfirm();
  const [newClass, setNewClass] = useState<string | null>(null); // name being typed, null = closed
  const [classErr, setClassErr] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);

  const load = useCallback(() => {
    classroomApi.get(id).then((x) => {
      setG(x); setName(x.name); setDescription(x.description || "");
      setMembers(x.members.map((m) => ({ ...m, status: "student" as const })));
    }).catch((e) => setMsg(errMsg(e, "Couldn't load group")));
    classroomApi.linksOf(id).then(setLinks).catch(() => {});
    classroomApi.list().then(setClasses).catch(() => {});
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!g) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      await classroomApi.update(id, { name: name.trim(), description: description.trim(), members: members.filter((m) => !isBlocked(m)).map(({ name, email }) => ({ name, email })) });
      setMsg(links.length ? `Saved · changes synced to ${links.length} linked classroom${links.length > 1 ? "s" : ""}.` : "Saved.");
      notifyClassroomsChanged(); load();
    } catch (e) { setMsg(errMsg(e, "Couldn't save")); } finally { setBusy(false); }
  };
  const linkTo = async () => {
    if (!target) return;
    try {
      const r = await classroomApi.link(target, [id]);
      setMsg(`Linked · ${r.added} new student${r.added === 1 ? "" : "s"} invited to ${classes.find((c) => c._id === target)?.name}.`);
      setTarget(""); notifyClassroomsChanged(); load();
    } catch (e) { setMsg(errMsg(e, "Couldn't link")); }
  };
  const unlink = (c: { _id: string; name: string }) => confirm({
    title: `Unlink from ${c.name}?`,
    message: "Future changes to this batch will stop syncing to the classroom. Students already in the class stay.",
    confirmLabel: "Unlink", tone: "warning", icon: "alert",
    onConfirm: async () => { await classroomApi.unlink(c._id, id, false); load(); },
  });
  // Classroom names must differ from group names (one name per teacher), so ask for one.
  const toClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = (newClass || "").trim();
    if (!n) return;
    setBusy(true); setClassErr("");
    try {
      if (dirty) await save();
      const c = await classroomApi.create({ name: n, description: g.description, members: [] });
      await classroomApi.link(c._id, [id]);
      notifyClassroomsChanged();
      router.push(`/teacher/classrooms/${c._id}`);
    } catch (err) {
      setClassErr(errMsg(err, "Couldn't create the classroom").replace("group", "classroom or group"));
      setBusy(false);
    }
  };
  const del = () => confirm({
    title: `Delete group "${g.name}"?`, message: "Linked classrooms keep their students; only the group and its links are removed.",
    confirmLabel: "Delete group", tone: "danger", icon: "delete",
    onConfirm: async () => { await classroomApi.remove(id); router.push("/teacher/students/groups"); },
  });

  const available = classes.filter((c) => !links.some((l) => l._id === c._id));
  const dirty = name.trim() !== g.name || description.trim() !== (g.description || "") ||
    JSON.stringify(members.map((m) => m.email).sort()) !== JSON.stringify(g.members.map((m) => m.email).sort());

  const visibleMembers = q
    ? members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase()))
    : members;
  const allSel = visibleMembers.length > 0 && visibleMembers.every((m) => sel.has(m.email));
  const toggleSel = (email: string) => setSel((prev) => {
    const next = new Set(prev);
    if (next.has(email)) next.delete(email);
    else next.add(email);
    return next;
  });
  const toggleAll = () => setSel((prev) => {
    const next = new Set(prev);
    if (allSel) visibleMembers.forEach((m) => next.delete(m.email));
    else visibleMembers.forEach((m) => next.add(m.email));
    return next;
  });
  const removeSelected = () => {
    if (!sel.size) return;
    const count = sel.size;
    confirm({
      title: `Remove ${count} student${count === 1 ? "" : "s"} from "${g.name}"?`,
      message: links.length
        ? `They will also leave ${links.length} linked classroom${links.length === 1 ? "" : "s"}.`
        : "They will be removed from this batch.",
      confirmLabel: `Remove ${count} student${count === 1 ? "" : "s"}`,
      tone: "danger",
      icon: "delete",
      onConfirm: async () => {
        const nextMembers = members.filter((m) => !sel.has(m.email));
        setMembers(nextMembers);
        setSel(new Set());
        await classroomApi.update(id, {
          name: name.trim(),
          description: description.trim(),
          members: nextMembers.filter((m) => !isBlocked(m)).map(({ name, email }) => ({ name, email })),
        });
        notifyClassroomsChanged();
        load();
      },
    });
  };

  const removeOne = (m: PickedStudent) => {
    confirm({
      title: `Remove ${m.name || m.email} from "${g.name}"?`,
      message: links.length
        ? `They will also leave ${links.length} linked classroom${links.length === 1 ? "" : "s"}.`
        : "They will be removed from this batch.",
      confirmLabel: "Remove student",
      tone: "danger",
      icon: "delete",
      onConfirm: async () => {
        const nextMembers = members.filter((x) => x.email !== m.email);
        setMembers(nextMembers);
        setSel((prev) => { const n = new Set(prev); n.delete(m.email); return n; });
        await classroomApi.update(id, {
          name: name.trim(),
          description: description.trim(),
          members: nextMembers.filter((x) => !isBlocked(x)).map(({ name, email }) => ({ name, email })),
        });
        notifyClassroomsChanged();
        load();
      },
    });
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      {dialog}
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: "My batches", href: "/teacher/students/groups" }, { label: g.name }]}
        title={g.name} sub={`${g.members.length} students · linked into ${links.length} classroom${links.length === 1 ? "" : "s"}`}
        actions={<button onClick={del} className={btn.danger}><Trash2 size={15} /> Delete</button>} />

      <BatchJoinCode classId={g._id} />

      <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
        <div className="card overflow-hidden">
          <section className="p-6 grid md:grid-cols-2 gap-4">
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Batch name</span><input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Description</span><input value={description} onChange={(e) => setDescription(e.target.value)} className={input} /></label>
          </section>
          <footer className="px-6 py-4 border-t border-line bg-paper/60 flex items-center justify-end gap-2">
            {msg && <span className="text-sm text-stone mr-auto">{msg}</span>}
            <button onClick={save} disabled={!dirty || busy || members.some((m) => m.status === "checking")} className={btn.primary}>{busy ? <Loader size={16} /> : <Save size={15} />} Save group</button>
          </footer>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          <section className="card p-5 space-y-3">
            <h3 className="font-semibold flex items-center gap-2"><Link2 size={15} className="text-rust" /> Linked classrooms</h3>
            <p className="text-xs text-stone">Members added to this batch join these classrooms (with an invite). Members removed leave them, unless another linked batch still has them.</p>
            {links.length ? (
              <ul className="divide-y divide-line">
                {links.map((c) => (
                  <li key={c._id} className="py-2 flex items-center gap-2 text-sm">
                    <School size={14} className="text-[#2f6f6a]" />
                    <Link href={`/teacher/classrooms/${c._id}`} className="flex-1 truncate hover:text-rust">{c.name}{c.archived && <span className="text-[10px] text-stone ml-1">archived</span>}</Link>
                    <button onClick={() => unlink(c)} className="text-xs text-stone hover:text-rust cursor-pointer">Unlink</button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-stone">Not linked to any classroom yet.</p>}
            {available.length > 0 && (
              <div className="flex gap-2 pt-1">
                <Dropdown
                  value={target}
                  onChange={setTarget}
                  label="Add to classroom"
                  placeholder="Add to classroom…"
                  className="flex-1"
                  options={[
                    { value: "", label: "Add to classroom…" },
                    ...available.map((c) => ({ value: c._id, label: `${c.name} (${c.memberCount})` })),
                  ]}
                />
                <button onClick={linkTo} disabled={!target} className={btn.primary}><Link2 size={14} /> Link</button>
              </div>
            )}
            {newClass === null ? (
              <button onClick={() => { setNewClass(`${g.name} · Class`); setClassErr(""); }} className={`${btn.ghost} w-full justify-center`}><Plus size={14} /> Create a classroom from this batch</button>
            ) : (
              <form onSubmit={toClassroom} className="rounded-xl border border-line bg-paper/60 p-3 space-y-2">
                <span className="block text-xs font-medium text-stone">New classroom name</span>
                <input autoFocus value={newClass} onChange={(e) => setNewClass(e.target.value)} maxLength={120} className={input} />
                <p className="text-[11px] text-stone">All {members.length} members get an invite; the classroom stays linked to this group.</p>
                {classErr && <p className="text-xs text-rust">{classErr}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setNewClass(null)} className={btn.ghost}>Cancel</button>
                  <button disabled={!newClass.trim() || busy} className={btn.primary}>{busy ? <Loader size={14} /> : <Plus size={14} />} Create</button>
                </div>
              </form>
            )}
          </section>
        </aside>
      </div>

      {/* Full-width standalone Students table with sticky header */}
      <section className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold flex items-center gap-2"><UsersRound size={16} className="text-[#6b5ca5]" /> Students ({members.length})</h2>
            {sel.size > 0 && (
              <button type="button" onClick={removeSelected} className={`${btn.danger} py-1.5 px-3 text-xs`}>
                <Trash2 size={13} /> Remove selected ({sel.size})
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5 w-60 focus-within:border-rust">
              <Search size={13} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter members…" className="bg-transparent outline-none text-xs w-full" />
            </label>
            <button type="button" onClick={() => setAddOpen(true)} className={`${btn.primary} py-1.5 px-3 text-xs`}>
              <UserPlus size={13} /> Add students
            </button>
          </div>
        </div>
        {!visibleMembers.length ? (
          <p className="text-sm text-stone py-8 text-center">{members.length ? "No students match your filter." : "No students in this batch yet. Click “Add students” to add some."}</p>
        ) : (
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-paper-2 z-10 shadow-[0_1px_0_var(--color-line)]">
                <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line text-left">
                  <th className="pl-6 pr-2 py-3 w-10">
                    <input type="checkbox" checked={allSel} onChange={toggleAll} aria-label="Select all visible students" className="accent-[var(--color-rust)] cursor-pointer" />
                  </th>
                  <th className="px-2 py-3 font-medium w-10">#</th>
                  <th className="px-3 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Email</th>
                  <th className="px-3 py-3 font-medium w-36">Status</th>
                  <th className="pr-6 py-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleMembers.map((m, idx) => (
                  <tr key={m.email} className={`hover:bg-paper/40 ${sel.has(m.email) ? "bg-rust/[0.04]" : ""}`}>
                    <td className="pl-6 pr-2 py-3">
                      <input type="checkbox" checked={sel.has(m.email)} onChange={() => toggleSel(m.email)} aria-label={`Select ${m.email}`} className="accent-[var(--color-rust)] cursor-pointer" />
                    </td>
                    <td className="px-2 py-3 text-xs text-stone tabular-nums">{idx + 1}</td>
                    <td className="px-3 py-3 font-medium text-char whitespace-nowrap">
                      <Link href={`/teacher/students/${encodeURIComponent(m.email)}`} className="hover:text-rust hover:underline">
                        {m.name || m.email.split("@")[0]}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-xs text-stone">{m.email}</td>
                    <td className="px-3 py-3 text-xs">
                      <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-label ${
                        m.status === "not_registered" ? "bg-[#d9a441]/15 text-[#8a6417]" : "bg-[#2f6f6a]/12 text-[#2f6f6a]"
                      }`}>
                        {m.status === "not_registered" ? "No account" : "Has account"}
                      </span>
                    </td>
                    <td className="pr-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => removeOne(m)}
                        aria-label={`Remove ${m.email}`}
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-stone hover:bg-paper hover:text-rust cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setAddOpen(false)}>
          <div className="card modal-panel w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl" onClick={(e) => e.stopPropagation()}>
            <header className="px-6 py-4 border-b border-line flex items-center justify-between">
              <h3 className="font-semibold flex items-center gap-2"><UserPlus size={16} className="text-rust" /> Add students to {g.name}</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="text-stone hover:text-char p-1 cursor-pointer" aria-label="Close">
                <X size={16} />
              </button>
            </header>
            <div className="p-6 overflow-y-auto">
              <StudentPicker kind="group" hideList hideQuickAdd value={members} onChange={setMembers} />
            </div>
            <footer className="px-6 py-3.5 border-t border-line bg-paper/60 flex items-center justify-between">
              <span className="text-xs text-stone">{members.length} total student{members.length === 1 ? "" : "s"} in batch</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setAddOpen(false)} className={btn.ghost}>Done</button>
                {dirty && (
                  <button type="button" onClick={async () => { await save(); setAddOpen(false); }} disabled={busy} className={btn.primary}>
                    {busy ? <Loader size={14} /> : <Save size={14} />} Save group
                  </button>
                )}
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
