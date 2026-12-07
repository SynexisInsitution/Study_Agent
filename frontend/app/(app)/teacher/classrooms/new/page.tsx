"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios/api";
import { useRouter } from "next/navigation";
import { classroomApi, notifyClassroomsChanged, PageHeader, btn, input, errMsg } from "@/components/teacher/classrooms";
import StudentPicker, { isBlocked, type PickedStudent } from "@/components/teacher/StudentPicker";
import { Loader } from "@/components/brand/Logo";
import { FileText, Users, Eye, School, CheckCircle2, CircleDashed, ShieldAlert, Mail } from "lucide-react";
import { useTeacherPolicy } from "@/lib/teacherPolicy";

export default function NewClassroomPage() {
  const router = useRouter();
  const policy = useTeacherPolicy();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [students, setStudents] = useState<PickedStudent[]>([]);

  useEffect(() => {
    if (!departmentId && (policy.hodDepartments || []).length > 0) {
      setDepartmentId(policy.hodDepartments![0]._id);
    }
  }, [policy.hodDepartments, departmentId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Optional: docs to assign (all sections, "assign" mode) once the class exists
  const [docs, setDocs] = useState<{ _id: string; fileName: string; sections: number; pages: number | null }[] | null>(null);
  const [docIds, setDocIds] = useState<Set<string>>(new Set());
  useEffect(() => { api.get("/api/teacher/docs").then((r) => setDocs(r.data.docs || [])).catch(() => setDocs([])); }, []);
  const toggleDoc = (id: string) => setDocIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const blocked = students.filter(isBlocked).length;
  const checking = students.some((s) => s.status === "checking");
  const label = "block text-xs font-medium text-stone mb-1.5";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blocked) return setError("Remove the teacher / institution accounts before creating the class.");
    setBusy(true);
    setError("");
    try {
      const c = await classroomApi.create({
        name: name.trim(),
        description: description.trim(),
        members: students.map(({ name, email }) => ({ name, email })),
        ...(departmentId ? { departmentId } : {}),
      });
      // Groups added via "Add from group" stay linked, so later changes sync
      const gids = [...new Set(students.filter((x) => x.fromGroup && !isBlocked(x)).map((x) => x.fromGroup!._id))];
      if (gids.length) await classroomApi.link(c._id, gids);
      for (const fid of docIds) {
        const { data } = await api.get(`/api/teacher/docs/${fid}`);
        const sections = (data.sections || []).map((x: { _id: string }) => ({ sectionId: x._id, mode: "assign" }));
        if (sections.length) await api.put(`/api/teacher/docs/${fid}/classes/${c._id}`, { sections });
      }
      notifyClassroomsChanged();
      router.push(`/teacher/classrooms/${c._id}`);
    } catch (err) {
      setError(errMsg(err, "Couldn't create classroom"));
      setBusy(false);
    }
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "New" }]} title="New classroom" />
      {!policy.loading && !policy.can("classrooms.create") && (
        <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">
          {policy.institution?.name || "Your institution"} doesn&apos;t allow your role to create classrooms. Ask an admin to create one for you.
        </p>
      )}
      {!policy.loading && policy.can("classrooms.create") && !policy.can("classrooms.direct") && (
        <p className="rounded-lg border border-line bg-paper-2 px-4 py-3 text-sm text-stone">
          At {policy.institution?.name}, students join classrooms through groups. Create the classroom with no students, then link a group from the classroom page.
        </p>
      )}
      <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
      <form onSubmit={submit} className="card overflow-hidden">
        <section className="p-6 grid md:grid-cols-2 gap-4 border-b border-line">
          <label className="block">
            <span className={label}>Classroom name *</span>
            <input required autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CSE 3rd year · Section A" className={input} />
          </label>
          <label className="block">
            <span className={label}>Description</span>
            <input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Subject, term, anything students should know" className={input} />
          </label>
          {(policy.hodDepartments || []).length === 1 && (
            <div className="md:col-span-2">
              <span className={label}>Department</span>
              <div className={`${input} bg-paper/60 text-char font-medium`}>
                {policy.hodDepartments![0].name}{policy.hodDepartments![0].code ? ` (${policy.hodDepartments![0].code})` : ""}
              </div>
            </div>
          )}
          {(policy.hodDepartments || []).length > 1 && (
            <label className="block md:col-span-2">
              <span className={label}>Department *</span>
              <select
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className={input}
              >
                {(policy.hodDepartments || []).map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}{d.code ? ` (${d.code})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
        <section className="p-6">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-semibold">Students <span className="text-stone font-normal text-sm">(optional)</span></h2>
            <span className="text-xs text-stone">Add one or more batches. They stay linked, so batch changes sync here.</span>
          </div>
          <StudentPicker groupOnly value={students} onChange={setStudents} />
        </section>
        <section className="p-6 border-t border-line">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-semibold">Docs <span className="text-stone font-normal text-sm">(optional)</span></h2>
            <span className="text-xs text-stone">Students get every section of the docs you tick. Fine-tune per section later.</span>
          </div>
          {docs === null ? <div className="py-4 flex justify-center"><Loader size={22} /></div>
            : !docs.length ? <p className="text-sm text-stone">No docs yet. <Link href="/teacher/docs/upload" className="text-rust">Upload one →</Link></p>
            : (
              <ul className="grid sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                {docs.map((d) => {
                  const on = docIds.has(d._id);
                  const none = !d.sections;
                  return (
                    <li key={d._id}>
                      <label className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${none ? "opacity-50 cursor-not-allowed border-line" : on ? "border-rust bg-rust/5 cursor-pointer" : "border-line hover:border-rust/50 cursor-pointer"}`}>
                        <input type="checkbox" disabled={none} checked={on} onChange={() => toggleDoc(d._id)} className="accent-[#c4622d] w-4 h-4" />
                        <FileText size={15} className="text-rust shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{d.fileName}</span>
                          <span className="block text-[11px] text-stone">{none ? "No sections yet — split it first" : `${d.sections} section${d.sections === 1 ? "" : "s"}${d.pages ? ` · ${d.pages} pages` : ""}`}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
        {error && <p role="alert" className="mx-6 mb-4 rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
        <footer className="px-6 py-4 border-t border-line bg-paper/60 flex items-center justify-end gap-3">
          <span className="text-xs text-stone mr-auto">{students.length ? `${students.length - blocked} students will be added` : "You can add students later too"}{docIds.size ? ` · ${docIds.size} doc${docIds.size === 1 ? "" : "s"} assigned` : ""}</span>
          <button type="button" onClick={() => router.back()} className={btn.ghost}>Cancel</button>
          <button type="submit" disabled={!name.trim() || busy || checking || blocked > 0} className={btn.primary}>
            {busy && <Loader size={16} />} Create classroom
          </button>
        </footer>
      </form>

      {/* Live preview */}
      <aside className="xl:sticky xl:top-6 space-y-4">
        <p className="text-xs font-medium text-stone flex items-center gap-1.5"><Eye size={13} /> Live preview</p>

        <div>
          <p className="text-[11px] text-stone mb-1.5">Your classroom card</p>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={`font-semibold text-lg truncate ${name.trim() ? "" : "text-stone/60"}`}>{name.trim() || "Classroom name"}</p>
                <p className="text-sm text-stone mt-1 line-clamp-2 min-h-[2.5rem]">{description.trim() || "No description"}</p>
              </div>
              <span className="font-label text-xs rounded-full bg-paper px-2.5 py-1 flex items-center gap-1 shrink-0"><Users size={12} /> {students.length - blocked}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              {[["—", "avg score"], ["0", "active"], ["0%", "tried viva"]].map(([v, l]) => (
                <div key={l} className="rounded-lg bg-paper py-2"><p className="font-label font-bold leading-none">{v}</p><p className="text-[10.5px] text-stone mt-1">{l}</p></div>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="text-[11px] text-stone mb-1.5">What students see</p>
          <div className="card overflow-hidden">
            <div className="px-5 py-4 bg-paper/60 border-b border-line flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-rust/10 text-rust flex items-center justify-center"><School size={18} /></span>
              <div className="min-w-0">
                <p className="font-semibold truncate">{name.trim() || "Classroom name"}</p>
                <p className="text-xs text-stone truncate">{description.trim() || "You haven't added a description yet."}</p>
              </div>
            </div>
            <div className="px-5 py-3 text-xs text-stone flex items-center gap-2"><Mail size={12} /> New students get an invite to join by email.</div>
          </div>
        </div>

        <div>
          <p className="text-[11px] text-stone mb-1.5">Roster summary</p>
          <div className="card p-5 space-y-3">
            {students.length === 0 ? (
              <p className="text-sm text-stone">No students yet. You can create the class empty and add them later.</p>
            ) : (
              <>
                {[
                  [<CheckCircle2 key="a" size={14} />, "Registered students", students.filter((x) => x.status === "student" || x.status === "no_role").length, "text-[#2f6f6a]"],
                  [<CircleDashed key="b" size={14} />, "Will be invited", students.filter((x) => x.status === "not_registered").length, "text-[#8a6417]"],
                  [<ShieldAlert key="c" size={14} />, "Blocked (teacher / institution)", blocked, "text-rust"],
                ].map(([icon, label, n, cls]) => (
                  <div key={label as string} className="flex items-center gap-2 text-sm">
                    <span className={cls as string}>{icon as React.ReactNode}</span>
                    <span className="flex-1">{label as string}</span>
                    <span className="font-label font-semibold">{n as number}</span>
                  </div>
                ))}
                <div className="h-2 rounded-full bg-line overflow-hidden flex">
                  <div className="bg-[#2f6f6a]" style={{ width: `${(students.filter((x) => x.status === "student" || x.status === "no_role").length / students.length) * 100}%` }} />
                  <div className="bg-[#d9a441]" style={{ width: `${(students.filter((x) => x.status === "not_registered").length / students.length) * 100}%` }} />
                  <div className="bg-rust" style={{ width: `${(blocked / students.length) * 100}%` }} />
                </div>
                <div className="flex -space-x-2 pt-1">
                  {students.filter((x) => !isBlocked(x)).slice(0, 8).map((x) => (
                    <span key={x.email} title={x.email} className="w-8 h-8 rounded-full bg-rust/10 text-rust border-2 border-paper-2 flex items-center justify-center font-label text-[11px]">{(x.name || x.email)[0]?.toUpperCase()}</span>
                  ))}
                  {students.length - blocked > 8 && <span className="w-8 h-8 rounded-full bg-paper border-2 border-paper-2 flex items-center justify-center font-label text-[10px] text-stone">+{students.length - blocked - 8}</span>}
                </div>
              </>
            )}
          </div>
        </div>
      </aside>
      </div>
    </div>
  );
}
