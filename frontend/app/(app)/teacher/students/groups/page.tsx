"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, UsersRound, Search, School } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import { useServerPage } from "@/components/ui/Pager";
import { classroomApi, type ClassroomSummary, PageHeader, Empty, btn, input, errMsg } from "@/components/teacher/classrooms";
import StudentPicker, { isBlocked, type PickedStudent } from "@/components/teacher/StudentPicker";
import { useTeacherPolicy } from "@/lib/teacherPolicy";

export default function GroupsPage() {
  const { can } = useTeacherPolicy();
  const router = useRouter();
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  useEffect(() => { const t = setTimeout(() => setQd(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  // Server-side: GET /api/groups?kind=group&page&limit=20&q
  const paged = useServerPage((page) => classroomApi.page(page, { kind: "group", q: qd }), [qd]);
  const groups = paged.items;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [students, setStudents] = useState<PickedStudent[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (paged.error) setError(errMsg(paged.error, "Couldn't load groups")); }, [paged.error]);

  const blocked = students.filter(isBlocked).length;
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const g = await classroomApi.createGroup({ name: name.trim(), description: description.trim(), members: students.filter((x) => !isBlocked(x)).map(({ name, email }) => ({ name, email })) });
      router.push(`/teacher/students/groups/${g._id}`);
    } catch (err) { setError(errMsg(err, "Couldn't create group")); setBusy(false); }
  };

  if (!groups) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const shown = groups;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: "Groups" }]}
        title="Student groups"
        sub="Reusable lists of students (batches, lab groups, sections). Link a group into any classroom and its members are added and kept in sync."
        actions={!creating && can("groups.manage") && <button onClick={() => setCreating(true)} className={btn.primary}><Plus size={15} /> New group</button>}
      />
      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}

      {creating && (
        <form onSubmit={create} className="card overflow-hidden">
          <section className="p-6 grid md:grid-cols-2 gap-4 border-b border-line">
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Group name *</span>
              <input required autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lab batch A" className={input} /></label>
            <label className="block"><span className="block text-xs font-medium text-stone mb-1.5">Description</span>
              <input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Who is in this group?" className={input} /></label>
          </section>
          <section className="p-6"><h2 className="font-semibold mb-3">Members</h2><StudentPicker kind="group" value={students} onChange={setStudents} /></section>
          <footer className="px-6 py-4 border-t border-line bg-paper/60 flex justify-end gap-2">
            <span className="text-xs text-stone mr-auto self-center">Groups don&apos;t send invitations. Students are invited when a group is linked into a classroom.</span>
            <button type="button" onClick={() => setCreating(false)} className={btn.ghost}>Cancel</button>
            <button disabled={!name.trim() || busy || students.some((s) => s.status === "checking")} className={btn.primary}>{busy && <Loader size={16} />} Create group{blocked ? ` (${blocked} blocked skipped)` : ""}</button>
          </footer>
        </form>
      )}

      {!groups.length && !qd && !creating ? (
        <Empty title="No groups yet">Create a group like <b>Lab batch A</b> once, then link it into any classroom.
          {can("groups.manage") && <div className="mt-5"><button onClick={() => setCreating(true)} className={btn.primary}><Plus size={15} /> New group</button></div>}</Empty>
      ) : (groups.length > 0 || !!qd) && (
        <>
          <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-2 max-w-sm focus-within:border-rust">
            <Search size={14} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search groups…" className="bg-transparent outline-none text-sm w-full" />
          </label>
          <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {shown.map((g) => (
              <Link key={g._id} href={`/teacher/students/groups/${g._id}`} className="card p-5 hover:border-rust/50 transition-colors group">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center shrink-0"><UsersRound size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate group-hover:text-rust">{g.name}</p>
                    <p className="text-xs text-stone truncate">{g.description || "No description"}</p>
                  </div>
                  <span className="font-label text-xs rounded-full bg-paper px-2.5 py-1">{g.memberCount}</span>
                </div>
                <p className="text-[11px] text-stone mt-4 inline-flex items-center gap-1"><School size={11} /> Open to link into classrooms</p>
              </Link>
            ))}
          </div>
          {paged.pager}
          </>
        </>
      )}
    </div>
  );
}
