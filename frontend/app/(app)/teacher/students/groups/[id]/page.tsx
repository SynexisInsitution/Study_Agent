"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { School, Link2, Trash2, Save, UsersRound, Search, Plus } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import BatchJoinCode from "@/components/teacher/BatchJoinCode";
import { classroomApi, type Classroom, type ClassroomSummary, PageHeader, btn, input, errMsg, notifyClassroomsChanged } from "@/components/teacher/classrooms";
import StudentPicker, { isBlocked, type PickedStudent } from "@/components/teacher/StudentPicker";
import { useConfirm } from "@/components/teacher/ConfirmDialog";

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

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      {dialog}
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: "My batches", href: "/teacher/students/groups" }, { label: g.name }]}
        title={g.name} sub={`${g.members.length} students · linked into ${links.length} classroom${links.length === 1 ? "" : "s"}`}
        actions={<button onClick={del} className={btn.danger}><Trash2 size={15} /> Delete</button>} />

      <BatchJoinCode classId={g._id} />

      <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
        <div className="card overflow-hidden">
          <section className="p-6 grid md:grid-cols-2 gap-4 border-b border-line">
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Batch name</span><input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Description</span><input value={description} onChange={(e) => setDescription(e.target.value)} className={input} /></label>
          </section>
          <section className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2"><UsersRound size={16} className="text-[#6b5ca5]" /> Members ({members.length})</h2>
              <label className="flex items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5 w-56 focus-within:border-rust">
                <Search size={13} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter members…" className="bg-transparent outline-none text-xs w-full" />
              </label>
            </div>
            <StudentPicker kind="group" value={q ? members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase())) : members}
              onChange={(v) => setMembers(q ? [...members.filter((m) => !`${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase())), ...v] : v)} />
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
                <select value={target} onChange={(e) => setTarget(e.target.value)} className="flex-1 rounded-lg border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer">
                  <option value="">Add to classroom…</option>
                  {available.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.memberCount})</option>)}
                </select>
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
    </div>
  );
}
