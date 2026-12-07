"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, Building2, FileText, GraduationCap, Layers, ShieldCheck, Trash2, Users } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { DEPARTMENTS_CHANGED, useAdmin, useGet, useTeachers, type Department } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select, Spinner } from "@/components/ui";

type DeptStudent = {
  email: string;
  name: string;
  rollNo: string;
  status: "invited" | "active";
  year: number | null;
  batches: { _id: string; name: string; year: number | null }[];
};

type DeptBatch = { _id: string; name: string; year: number | null; memberCount: number };
type DeptClass = { _id: string; name: string; code: string; year: string; advisorName: string | null; teacherCount: number };
type DeptTeacher = { userId: string; name: string; email: string; isHod: boolean; joinedAt: string };
type DeptDoc = {
  _id: string;
  fileId: string;
  fileName: string;
  uploadedAt: string;
  classroomName: string;
  batchId: string | null;
  teacherId: string;
  teacherName: string;
  sectionsCount: number;
};

type DetailResp = {
  department: Department;
  students: DeptStudent[];
  batches: DeptBatch[];
  classes: DeptClass[];
  teachers: DeptTeacher[];
  docs: DeptDoc[];
};

const ORDINAL = (y: number) => (y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : `${y}th`);

export default function DepartmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAdmin();
  const { teachers: allTeachers } = useTeachers();
  const { data, error, loading, reload } = useGet<DetailResp>(`/api/admin/departments/${id}/detail`);

  const [tab, setTab] = useState<"students" | "batches" | "classes" | "teachers" | "docs">("students");
  const [yearTab, setYearTab] = useState<string>("all");
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", durationYears: "4", hodId: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const dept = data?.department;
  const students = useMemo(() => data?.students || [], [data]);
  const batches = useMemo(() => data?.batches || [], [data]);
  const classes = useMemo(() => data?.classes || [], [data]);
  const teachers = useMemo(() => data?.teachers || [], [data]);
  const docs = useMemo(() => data?.docs || [], [data]);

  const years = useMemo(() => {
    const dur = dept?.durationYears || 4;
    return Array.from({ length: dur }, (_, i) => i + 1);
  }, [dept?.durationYears]);

  const studentsByYear = useMemo(() => {
    const map = new Map<string, DeptStudent[]>();
    for (const y of years) map.set(String(y), []);
    map.set("unassigned", []);
    for (const s of students) {
      const key = s.year && s.year >= 1 && s.year <= (dept?.durationYears || 4) ? String(s.year) : "unassigned";
      map.get(key)?.push(s);
    }
    return map;
  }, [students, years, dept?.durationYears]);

  const visibleStudents = useMemo(() => {
    if (yearTab === "all") return students;
    return studentsByYear.get(yearTab) || [];
  }, [yearTab, students, studentsByYear]);

  const openEdit = () => {
    if (!dept) return;
    setForm({
      name: dept.name || "",
      code: dept.code || "",
      durationYears: String(dept.durationYears || 4),
      hodId: dept.hodId || "",
      description: dept.description || "",
    });
    setErr(null);
    setEditOpen(true);
  };

  const saveEdit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.patch(`/api/admin/departments/${id}`, {
        name: form.name,
        code: form.code,
        durationYears: Number(form.durationYears) || 4,
        hodId: form.hodId || null,
        description: form.description,
      });
      setEditOpen(false);
      window.dispatchEvent(new Event(DEPARTMENTS_CHANGED));
      refreshPanel();
      await reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const delDept = async () => {
    if (!dept || !confirm(`Delete department "${dept.name}"? Students, batches, classes, and teachers will be unassigned from this department.`)) return;
    await api.delete(`/api/admin/departments/${id}`);
    window.dispatchEvent(new Event(DEPARTMENTS_CHANGED));
    refreshPanel();
    router.push("/departments");
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!dept) return <Card><Empty>Department not found. This department may have been removed.</Empty></Card>;

  return (
    <div>
      <div className="mb-3">
        <Link href="/departments" className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--ink)]">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to departments
        </Link>
      </div>

      <PageHeader
        title={dept.name}
        sub={`${dept.code ? `${dept.code} · ` : ""}${dept.durationYears}-Year Course · HOD: ${dept.hodName || "Unassigned"}`}
        action={can("departments.manage") && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={openEdit}>Edit department</Button>
            <Button variant="danger" onClick={delDept}><Trash2 className="w-4 h-4" /></Button>
          </div>
        )}
      />

      {dept.description && (
        <Card className="p-3.5 mb-4 text-xs text-[var(--muted)]">{dept.description}</Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><GraduationCap className="w-3.5 h-3.5" /> Students</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">{students.length}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Batches</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">{batches.length}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" /> Classes</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">{classes.length}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Teachers</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">{teachers.length}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Shared Docs</div>
          <div className="text-xl font-bold text-[var(--ink)] mt-1">{docs.length}</div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-2 mb-4">
        {([
          ["students", `Students by Year (${students.length})`],
          ["batches", `Batches (${batches.length})`],
          ["classes", `Classes (${classes.length})`],
          ["teachers", `Teachers (${teachers.length})`],
          ["docs", `Docs (${docs.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition ${
              tab === key ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "text-[var(--muted)] hover:bg-[var(--card)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Students by Year Tab */}
      {tab === "students" && (
        <div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            <button
              onClick={() => setYearTab("all")}
              className={`px-2.5 py-1 rounded-[6px] text-xs border ${
                yearTab === "all" ? "bg-[var(--brand)] text-white border-[var(--brand)]" : "border-[var(--line)] text-[var(--muted)]"
              }`}
            >
              All ({students.length})
            </button>
            {years.map((y) => {
              const count = studentsByYear.get(String(y))?.length || 0;
              return (
                <button
                  key={y}
                  onClick={() => setYearTab(String(y))}
                  className={`px-2.5 py-1 rounded-[6px] text-xs border ${
                    yearTab === String(y) ? "bg-[var(--brand)] text-white border-[var(--brand)]" : "border-[var(--line)] text-[var(--muted)]"
                  }`}
                >
                  {ORDINAL(y)} Year ({count})
                </button>
              );
            })}
            {(studentsByYear.get("unassigned")?.length || 0) > 0 && (
              <button
                onClick={() => setYearTab("unassigned")}
                className={`px-2.5 py-1 rounded-[6px] text-xs border ${
                  yearTab === "unassigned" ? "bg-[var(--brand)] text-white border-[var(--brand)]" : "border-[var(--line)] text-[var(--muted)]"
                }`}
              >
                Unassigned ({studentsByYear.get("unassigned")?.length || 0})
              </button>
            )}
          </div>

          {!visibleStudents.length ? (
            <Card><Empty>No students in this year. Assign students to this department and year from All students or Batches.</Empty></Card>
          ) : (
            <Card className="overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg)] text-left text-[11px] uppercase tracking-wider text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2.5 px-4">Student</th>
                    <th className="py-2.5 px-4">Roll No</th>
                    <th className="py-2.5 px-4">Year</th>
                    <th className="py-2.5 px-4">Batches</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {visibleStudents.map((s) => (
                    <tr key={s.email} className="hover:bg-[var(--bg)]/50">
                      <td className="py-2.5 px-4">
                        <Link href={`/students/${encodeURIComponent(s.email)}`} className="font-medium text-[var(--ink)] hover:text-[var(--brand)]">
                          {s.name || s.email}
                        </Link>
                        {s.name && <div className="text-[11px] text-[var(--muted)]">{s.email}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[var(--muted)]">{s.rollNo || "—"}</td>
                      <td className="py-2.5 px-4 text-xs">
                        {s.year ? <Badge tone="brand">{ORDINAL(s.year)} Year</Badge> : <span className="text-[var(--muted)]">—</span>}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {s.batches.length ? s.batches.map((b) => (
                            <Link key={b._id} href={`/students/groups?g=${b._id}`}>
                              <Badge>{b.name}</Badge>
                            </Link>
                          )) : <span className="text-xs text-[var(--muted)]">—</span>}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <Badge tone={s.status === "active" ? "ok" : "warn"}>{s.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* Batches Tab */}
      {tab === "batches" && (
        !batches.length ? (
          <Card><Empty>No batches in this department. Create or assign a batch to this department from All batches.</Empty></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {batches.map((b) => (
              <Link key={b._id} href={`/students/groups?g=${b._id}`}>
                <Card className="p-4 hover:border-[var(--brand)] transition">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--ink)]">{b.name}</div>
                    {b.year && <Badge tone="brand">{ORDINAL(b.year)} Year</Badge>}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-2">{b.memberCount} student{b.memberCount === 1 ? "" : "s"}</div>
                </Card>
              </Link>
            ))}
          </div>
        )
      )}

      {/* Classes Tab */}
      {tab === "classes" && (
        !classes.length ? (
          <Card><Empty>No classes in this department. Link a class to this department or its batches.</Empty></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {classes.map((c) => (
              <Link key={c._id} href={`/batches/${c._id}`}>
                <Card className="p-4 hover:border-[var(--brand)] transition">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--ink)]">{c.name}</div>
                    {c.code && <Badge>{c.code}</Badge>}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-2">
                    {c.year || "No session"} · Advisor: {c.advisorName || "—"} · {c.teacherCount} teacher{c.teacherCount === 1 ? "" : "s"}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )
      )}

      {/* Teachers Tab */}
      {tab === "teachers" && (
        !teachers.length ? (
          <Card><Empty>No teachers assigned to this department. Assign teachers to this department from All teachers.</Empty></Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg)] text-left text-[11px] uppercase tracking-wider text-[var(--muted)] border-b border-[var(--line)]">
                <tr>
                  <th className="py-2.5 px-4">Teacher</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {teachers.map((t) => (
                  <tr key={t.userId} className="hover:bg-[var(--bg)]/50">
                    <td className="py-2.5 px-4">
                      <Link href={`/teachers/${t.userId}`} className="font-medium text-[var(--ink)] hover:text-[var(--brand)]">
                        {t.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--muted)]">{t.email}</td>
                    <td className="py-2.5 px-4">
                      {t.isHod ? (
                        <Badge tone="brand"><ShieldCheck className="w-3 h-3 inline mr-1" />HOD</Badge>
                      ) : (
                        <span className="text-xs text-[var(--muted)]">Faculty</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {/* Docs Tab */}
      {tab === "docs" && (
        !docs.length ? (
          <Card><Empty>No shared docs yet. Documents shared by teachers to classrooms belonging to batches in this department will appear here.</Empty></Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg)] text-left text-[11px] uppercase tracking-wider text-[var(--muted)] border-b border-[var(--line)]">
                <tr>
                  <th className="py-2.5 px-4">Document</th>
                  <th className="py-2.5 px-4">Classroom</th>
                  <th className="py-2.5 px-4">Shared By</th>
                  <th className="py-2.5 px-4">Sections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {docs.map((doc) => (
                  <tr key={doc._id} className="hover:bg-[var(--bg)]/50">
                    <td className="py-2.5 px-4 font-medium text-[var(--ink)] flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[var(--brand)] shrink-0" />
                      {doc.fileName}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--muted)]">
                      {doc.batchId ? (
                        <Link href={`/batches/${doc.batchId}`} className="hover:text-[var(--brand)]">{doc.classroomName}</Link>
                      ) : doc.classroomName}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--muted)]">{doc.teacherName}</td>
                    <td className="py-2.5 px-4 text-xs text-[var(--muted)]">{doc.sectionsCount || "All"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit department">
        <div className="space-y-3">
          {err && <ErrorNote>{err}</ErrorNote>}
          <Field label="Department name *">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Field>
            <Field label="Course duration">
              <Select value={form.durationYears} onChange={(e) => setForm({ ...form, durationYears: e.target.value })}>
                <option value="1">1-Year Course</option>
                <option value="2">2-Year Course</option>
                <option value="3">3-Year Course</option>
                <option value="4">4-Year Course</option>
                <option value="5">5-Year Course</option>
                <option value="6">6-Year Course</option>
              </Select>
            </Field>
          </div>
          <Field label="Head of Department (HOD)">
            <Select value={form.hodId} onChange={(e) => setForm({ ...form, hodId: e.target.value })}>
              <option value="">Unassigned</option>
              {allTeachers.map((t) => (
                <option key={t.userId} value={t.userId}>{t.name || t.email}</option>
              ))}
            </Select>
          </Field>
          <Field label="Description">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={saveEdit} disabled={busy || !form.name.trim()}>
              {busy ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
