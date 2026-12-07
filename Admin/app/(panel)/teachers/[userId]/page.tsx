"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, Layers, School, GraduationCap, Mic, ClipboardList, FileText, ShieldCheck, Search, Check, X, Building2 } from "lucide-react";
import { useAdmin, useDepartments, useGet, type Batch } from "@/lib/admin";
import api, { errMsg } from "@/lib/api";
import { refreshPanel } from "@/components/AdminShell";
import { Card, Spinner, ErrorNote, Empty, Badge, Table, Input, Select, Stat, Button, Modal } from "@/components/ui";

type Detail = {
  teacher: { userId: string; name: string; email: string; profilePicture: string | null; joinedAt: string; departmentId: string | null; departmentName: string | null; hodOf: { _id: string; name: string; code: string }[]; role: { name: string; permissions: string[] } | null };
  stats: { batches: number; classrooms: number; groups: number; students: number; docs: number; vivas: number; vivaCompletions: number; vivaAvg: number | null; homework: number; toGrade: number };
  batches: { _id: string; name: string; code: string; year: string; isAdvisor: boolean; advisor: string | null; groups: number; students: number }[];
  classrooms: { _id: string; name: string; batchId?: string | null; archived: boolean; members: number; joined: number; linkedGroups: number; assignedAt?: string | null; updatedAt: string }[];
  groups: { _id: string; name: string; members: number; linkedTo: string[] }[];
  students: { email: string; name: string; classes: string[]; joined: boolean }[];
  vivas: { _id: string; title: string; doc: string; section: string; difficulty: string; dueAt: string | null; createdAt: string; assigned: number; completed: number; avg: number | null }[];
  homework: { _id: string; title: string; dueAt: string | null; createdAt: string; maxMarks: number; assigned: number; submitted: number; graded: number }[];
  docs: { _id: string; name: string; uploadedAt: string }[];
};

const PERM_LABEL: Record<string, string> = {
  "classrooms.create": "Create classrooms", "classrooms.delete": "Delete classrooms", "groups.manage": "Manage batches",
  "classrooms.direct": "Add students directly", "students.external": "Students outside the list",
};
const d = (x: string | null) => (x ? new Date(x).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "—");
const tone = (p: number | null) => (p == null ? "text-stone" : p >= 85 ? "text-green-700" : p >= 70 ? "text-char" : p >= 50 ? "text-amber-700" : "text-red-700");
type Tab = "batches" | "students" | "vivas" | "homework" | "docs";

export default function TeacherDetail({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = use(params);
  const { data, loading, error, reload } = useGet<Detail>(`/api/admin/teachers/${userId}/detail`);
  const { can } = useAdmin();
  const { departments } = useDepartments();
  const canAssign = can("batches.manage");
  const canManageTeachers = can("teachers.manage");
  const [savingDept, setSavingDept] = useState(false);
  const saveDept = async (departmentId: string) => {
    setSavingDept(true);
    try {
      await api.patch(`/api/admin/teachers/${userId}/department`, { departmentId: departmentId || null });
      await reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setSavingDept(false);
    }
  };
  const allBatches = useGet<{ batches: Batch[] }>(canAssign ? "/api/admin/batches" : null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [assignErr, setAssignErr] = useState<string | null>(null);
  const openAssign = () => { setPicked(new Set((data?.batches || []).map((b) => String(b._id)))); setAssignErr(null); setAssignOpen(true); };
  const saveAssign = async () => {
    setSaving(true); setAssignErr(null);
    try { await api.put(`/api/admin/teachers/${userId}/batches`, { batchIds: [...picked] }); setAssignOpen(false); await reload(); allBatches.reload(); refreshPanel(); }
    catch (e) { setAssignErr(errMsg(e)); } finally { setSaving(false); }
  };
  const [tab, setTab] = useState<Tab>("batches");
  const [q, setQ] = useState("");
  const students = useMemo(() => (data?.students || []).filter((s) => !q || s.email.includes(q.toLowerCase()) || s.name.toLowerCase().includes(q.toLowerCase())), [data, q]);

  if (loading) return <Spinner />;
  if (error || !data) return <><Back /><ErrorNote>{error}</ErrorNote></>;
  const { teacher: t, stats } = data;

  const tiles = [
    { label: "Classes", value: stats.batches, icon: Layers },
    { label: "Students", value: stats.students, icon: GraduationCap },
    { label: "Vivas raised", value: stats.vivas, icon: Mic },
    { label: "Viva average", value: stats.vivaAvg == null ? "—" : `${stats.vivaAvg}%`, icon: Mic, cls: tone(stats.vivaAvg) },
    { label: "To grade", value: stats.toGrade, icon: ClipboardList, cls: stats.toGrade ? "text-amber-700" : "" },
  ];
  const tabs: [Tab, string][] = [
    ["batches", `Classes (${data.batches.length})`],
    ["students", `Students (${data.students.length})`], ["vivas", `Vivas (${data.vivas.length})`],
    ["homework", `Assignments (${data.homework.length})`], ["docs", `Docs (${stats.docs})`],
  ];

  return (
    <>
      <Back />
      <Card className="p-6 mb-4">
        <div className="flex flex-wrap items-start gap-4">
          {t.profilePicture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={t.profilePicture} alt="" className="size-16 rounded-full" />
            : <span className="size-16 rounded-full bg-brand/10 text-brand text-xl font-semibold grid place-items-center">{(t.name || t.email)[0].toUpperCase()}</span>}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{t.name || t.email}</h1>
              {t.role && <Badge tone="brand"><ShieldCheck className="size-3 mr-1" />{t.role.name}</Badge>}
              {t.hodOf?.map((h) => (
                <Link key={h._id} href={`/departments/${h._id}`}>
                  <Badge tone="brand">HOD · {h.code || h.name}</Badge>
                </Link>
              ))}
              {t.departmentId && (
                <Link href={`/departments/${t.departmentId}`}>
                  <Badge><Building2 className="size-3 mr-1" />{t.departmentName || "Department"}</Badge>
                </Link>
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1.5 text-sm text-stone">
              <span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" />{t.email}</span>
              <span>Joined institution {d(t.joinedAt)}</span>
            </div>
            {canManageTeachers && (
              <div className="flex items-center gap-2 mt-3 text-xs">
                <span className="text-stone">Department:</span>
                <div className="w-48 shrink-0">
                  <Select
                    value={t.departmentId || ""}
                    disabled={savingDept}
                    onChange={(e) => saveDept(e.target.value)}
                    className="py-1"
                  >
                    <option value="">No department</option>
                    {departments.map((dep) => <option key={dep._id} value={dep._id}>{dep.name}</option>)}
                  </Select>
                </div>
                {savingDept && <span className="text-stone">Saving…</span>}
              </div>
            )}
          </div>
          {canAssign && <Button onClick={openAssign}><Layers className="size-4" /> Assign to classes</Button>}
        </div>
        {t.role && (
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-5 pt-5 border-t border-line text-xs">
            {Object.entries(PERM_LABEL).map(([p, l]) => {
              const on = t.role!.permissions.includes(p);
              return <span key={p} className={`inline-flex items-center gap-1 ${on ? "text-char" : "text-stone line-through"}`}>{on ? <Check className="size-3.5 text-green-700" /> : <X className="size-3.5" />}{l}</span>;
            })}
            <Link href="/roles" className="text-brand hover:underline ml-auto">Change in Teacher roles →</Link>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-6">
        {tiles.map(({ label, value, icon: I, cls }) => (
          <Stat key={label} label={label} value={value} icon={I} className={cls} />
        ))}
      </div>

      <div className="flex gap-6 border-b border-line mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>{l}</button>
        ))}
      </div>

      {tab === "batches" && (() => {
        const advising = data.batches.filter((b) => b.isAdvisor);
        const nonAdvisorBatches = data.batches.filter((b) => !b.isAdvisor);
        if (!data.batches.length && !data.classrooms.length) {
          return (
            <Card>
              <Empty>
                Not assigned to any class yet.{canAssign && <> <button onClick={openAssign} className="text-brand underline cursor-pointer">Assign to classes</button></>}
              </Empty>
            </Card>
          );
        }
        return (
          <div className="space-y-4">
            {advising.length > 0 && (
              <Card>
                <h3 className="font-label font-semibold px-5 py-4 border-b border-line flex items-center gap-2">
                  <ShieldCheck className="size-4 text-brand" /> Faculty advisor ({advising.length})
                </h3>
                <Table head={["Class", "Code / Year", "Batches", "Students"]}>
                  {advising.map((b) => (
                    <tr key={b._id} className="hover:bg-paper/50">
                      <td className="px-5 py-3">
                        <Link href={`/batches/${b._id}`} className="font-medium hover:text-brand hover:underline">{b.name}</Link>
                      </td>
                      <td className="px-5 py-3 text-stone">{[b.code, b.year].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-5 py-3 tabular-nums text-stone">{b.groups}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{b.students}</td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )}

            {data.classrooms.length > 0 && (
              <Card>
                <h3 className="font-label font-semibold px-5 py-4 border-b border-line flex items-center gap-2">
                  <School className="size-4 text-stone" /> Classes &amp; Subjects ({data.classrooms.length})
                </h3>
                <Table head={["Class / Subject", "Assigned", "Students", "Joined"]}>
                  {data.classrooms.map((c) => (
                    <tr key={c._id} className="hover:bg-paper/50">
                      <td className="px-5 py-3 font-medium">
                        {c.batchId ? (
                          <Link href={`/batches/${c.batchId}`} className="hover:text-brand hover:underline">{c.name}</Link>
                        ) : c.name}
                      </td>
                      <td className="px-5 py-3 text-stone">{d(c.assignedAt || null)}</td>
                      <td className="px-5 py-3 tabular-nums text-stone">{c.members}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{c.joined}/{c.members}</td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )}

            {nonAdvisorBatches.length > 0 && (
              <Card>
                <h3 className="font-label font-semibold px-5 py-4 border-b border-line flex items-center gap-2">
                  <Layers className="size-4 text-stone" /> Assigned classes ({nonAdvisorBatches.length})
                </h3>
                <Table head={["Class", "Advisor", "Batches", "Students"]}>
                  {nonAdvisorBatches.map((b) => (
                    <tr key={b._id} className="hover:bg-paper/50">
                      <td className="px-5 py-3"><Link href={`/batches/${b._id}`} className="font-medium hover:text-brand">{b.name}</Link><p className="text-xs text-stone">{[b.code, b.year].filter(Boolean).join(" · ")}</p></td>
                      <td className="px-5 py-3 text-stone">{b.advisor || "—"}</td>
                      <td className="px-5 py-3 tabular-nums text-stone">{b.groups}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{b.students}</td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )}
          </div>
        );
      })()}

      {tab === "students" && (
        <Card>
          <div className="px-5 py-3 border-b border-line">
            <div className="relative max-w-xs">
              <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" className="pl-9 py-1.5" />
            </div>
          </div>
          {!students.length ? <Empty>No students in this teacher&apos;s classrooms.</Empty> : (
            <Table head={["Student", "Classrooms", "Status"]}>
              {students.map((s) => (
                <tr key={s.email} className="hover:bg-paper/50">
                  <td className="px-5 py-3"><Link href={`/students/${encodeURIComponent(s.email)}`} className="font-medium hover:text-brand">{s.name || s.email.split("@")[0]}</Link><p className="text-xs text-stone">{s.email}</p></td>
                  <td className="px-5 py-3"><div className="flex flex-wrap gap-1">{s.classes.map((c) => <Badge key={c}>{c}</Badge>)}</div></td>
                  <td className="px-5 py-3 text-right text-xs">{s.joined ? "Joined" : <span className="text-amber-700">Invited</span>}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "vivas" && (
        <Card>
          {!data.vivas.length ? <Empty>No vivas raised yet.</Empty> : (
            <Table head={["Viva", "Created", "Due", "Completed", "Average"]}>
              {data.vivas.map((v) => (
                <tr key={v._id} className="hover:bg-paper/50">
                  <td className="px-5 py-3"><p className="font-medium">{v.title}</p><p className="text-xs text-stone">{[v.doc, v.section].filter(Boolean).join(" · ")} · {v.difficulty}</p></td>
                  <td className="px-5 py-3 text-stone">{d(v.createdAt)}</td>
                  <td className="px-5 py-3 text-stone">{d(v.dueAt)}</td>
                  <td className="px-5 py-3 tabular-nums">
                    {v.completed} / {v.assigned}
                    <div className="h-1 bg-line mt-1 w-20"><div className="h-full bg-brand" style={{ width: `${v.assigned ? (v.completed / v.assigned) * 100 : 0}%` }} /></div>
                  </td>
                  <td className={`px-5 py-3 text-right tabular-nums font-medium ${tone(v.avg)}`}>{v.avg == null ? "—" : `${v.avg}%`}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "homework" && (
        <Card>
          {!data.homework.length ? <Empty>No assignments yet.</Empty> : (
            <Table head={["Assignment", "Due", "Submitted", "Graded"]}>
              {data.homework.map((h) => (
                <tr key={h._id} className="hover:bg-paper/50">
                  <td className="px-5 py-3"><p className="font-medium">{h.title}</p><p className="text-xs text-stone">Out of {h.maxMarks} · created {d(h.createdAt)}</p></td>
                  <td className="px-5 py-3 text-stone">{d(h.dueAt)}</td>
                  <td className="px-5 py-3 tabular-nums">{h.submitted} / {h.assigned}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{h.graded} / {h.submitted} {h.submitted > h.graded && <Badge tone="warn">{h.submitted - h.graded} to grade</Badge>}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "docs" && (
        <Card>
          {!data.docs.length ? <Empty>No documents uploaded.</Empty> : (
            <ul className="divide-y divide-line">
              {data.docs.map((f) => (
                <li key={f._id} className="px-5 py-3 text-sm flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 min-w-0"><FileText className="size-4 text-stone shrink-0" /><span className="truncate">{f.name}</span></span>
                  <span className="text-xs text-stone shrink-0">{d(f.uploadedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Modal open={assignOpen} title={`Assign ${t.name || t.email} to classes`} onClose={() => setAssignOpen(false)}>
        <p className="text-sm text-stone mb-3">Tick every class this teacher teaches. They&apos;ll see these classes and their results in the teacher app.</p>
        <div className="border border-line max-h-[50vh] overflow-auto divide-y divide-line">
          {allBatches.loading ? <Spinner /> : !allBatches.data?.batches.length ? <Empty>No classes yet — create one under Classes.</Empty> :
            allBatches.data.batches.map((b) => {
              const on = picked.has(b._id);
              const isAdv = b.advisorId === userId;
              return (
                <label key={b._id} className="flex items-center gap-3 px-4 py-3 text-sm cursor-pointer hover:bg-paper/50">
                  <input type="checkbox" checked={on} className="accent-[var(--color-brand)]"
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(b._id)) n.delete(b._id); else n.add(b._id); return n; })} />
                  <span className="flex-1 min-w-0"><span className="font-medium">{b.name}</span> <span className="text-xs text-stone">{[b.code, b.year].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-xs text-stone">{b.studentCount} students</span>
                  {isAdv && <Badge tone="brand">Advisor</Badge>}
                </label>
              );
            })}
        </div>
        {[...(data.batches || [])].some((b) => b.isAdvisor && !picked.has(String(b._id))) && (
          <p className="text-xs text-amber-700 mt-3">Unticking a class they advise also removes them as its faculty advisor.</p>
        )}
        <ErrorNote>{assignErr}</ErrorNote>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setAssignOpen(false)}>Cancel</Button>
          <Button onClick={saveAssign} loading={saving}>Save · {picked.size} class{picked.size === 1 ? "" : "es"}</Button>
        </div>
      </Modal>
    </>
  );
}

function Back() {
  return <Link href="/teachers" className="inline-flex items-center gap-1 text-sm text-stone hover:text-char mb-4"><ArrowLeft className="size-4" /> Teachers</Link>;
}
