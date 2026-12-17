"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { BookOpen, Building2, FileText, GraduationCap, Layers, Plus, ShieldCheck, Trash2, Users, X, BarChart3, TrendingUp, Activity } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { DEPARTMENTS_CHANGED, useAdmin, useGet, useTeachers, type Batch, type Department, type Group } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select, Spinner, Stat } from "@/components/ui";
import { BarChart, Donut, LineChart } from "@/components/charts";
import UsageView from "@/components/UsageView";

type DeptStudent = {
  email: string;
  name: string;
  rollNo: string;
  status: "invited" | "active";
  year: number | null;
  batches: { _id: string; name: string; year: number | null }[];
};

type DeptBatch = { _id: string; name: string; year: number | null; memberCount: number };
type DeptClass = { _id: string; name: string; code: string; year: string; advisorName: string | null; teacherCount: number; totalCredits?: number | null; groupIds?: string[] };
type DeptTeacher = { userId: string; name: string; email: string; isHod?: boolean; joinedAt: string };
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
  analytics?: {
    avgScore: number | null;
    vivasTotal: number;
    weeklyTrend: { label: string; avg: number | null }[];
    daily: { date: string; vivas: number; chats: number }[];
    distribution: { band: string; count: number }[];
    weakTopics: { topic: string; count: number }[];
  };
};

const ORDINAL = (y: number) => (y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : `${y}th`);

export default function DepartmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, me } = useAdmin();
  const isHod = me.role.key === "hod"; // Suggested by Claude: HOD edits their department's details only
  const { teachers: allTeachers } = useTeachers();
  const { data, error, loading, reload } = useGet<DetailResp>(`/api/admin/departments/${id}/detail`);
  const canManage = can("departments.manage") && !isHod;
  const allGroupsRes = useGet<{ groups: Group[] }>(canManage ? "/api/admin/groups" : null);
  const allClassesRes = useGet<{ batches: Batch[] }>(canManage ? "/api/admin/batches" : null);

  const [tab, setTab] = useState<"students" | "batches" | "classes" | "teachers" | "docs" | "usage">("students");
  const [yearTab, setYearTab] = useState<string>("all");
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", durationYears: "4", hodId: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [assignMode, setAssignMode] = useState<"batches" | "classes" | "teachers" | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [assignBusy, setAssignBusy] = useState(false);
  const [batchClassTarget, setBatchClassTarget] = useState<DeptBatch | null>(null);
  const [pickedClasses, setPickedClasses] = useState<Set<string>>(new Set());
  const [batchClassBusy, setBatchClassBusy] = useState(false);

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

  const openAssign = (mode: "batches" | "classes" | "teachers") => {
    if (mode === "batches") setPicked(new Set(batches.map((b) => String(b._id))));
    if (mode === "classes") setPicked(new Set(classes.map((c) => String(c._id))));
    if (mode === "teachers") setPicked(new Set(teachers.map((t) => String(t.userId))));
    setAssignMode(mode);
  };

  const togglePick = (key: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const saveAssign = async () => {
    if (!assignMode) return;
    setAssignBusy(true);
    try {
      if (assignMode === "batches") {
        const cur = new Set(batches.map((b) => String(b._id)));
        const all = allGroupsRes.data?.groups || [];
        const ops: Promise<unknown>[] = [];
        for (const g of all) {
          const gid = String(g._id);
          if (picked.has(gid) && !cur.has(gid)) ops.push(api.patch(`/api/admin/groups/${gid}`, { departmentId: id }));
          else if (!picked.has(gid) && cur.has(gid)) ops.push(api.patch(`/api/admin/groups/${gid}`, { departmentId: null }));
        }
        await Promise.all(ops);
        allGroupsRes.reload();
      } else if (assignMode === "classes") {
        const cur = new Set(classes.map((c) => String(c._id)));
        const all = allClassesRes.data?.batches || [];
        const ops: Promise<unknown>[] = [];
        for (const c of all) {
          const cid = String(c._id);
          if (picked.has(cid) && !cur.has(cid)) ops.push(api.patch(`/api/admin/batches/${cid}`, { departmentId: id }));
          else if (!picked.has(cid) && cur.has(cid)) ops.push(api.patch(`/api/admin/batches/${cid}`, { departmentId: null }));
        }
        await Promise.all(ops);
        allClassesRes.reload();
      } else if (assignMode === "teachers") {
        const cur = new Set(teachers.map((t) => String(t.userId)));
        const ops: Promise<unknown>[] = [];
        for (const t of allTeachers) {
          const uid = String(t.userId);
          if (picked.has(uid) && !cur.has(uid)) ops.push(api.patch(`/api/admin/teachers/${uid}/department`, { departmentId: id }));
          else if (!picked.has(uid) && cur.has(uid)) ops.push(api.patch(`/api/admin/teachers/${uid}/department`, { departmentId: null }));
        }
        await Promise.all(ops);
      }
      setAssignMode(null);
      window.dispatchEvent(new Event(DEPARTMENTS_CHANGED));
      refreshPanel();
      await reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setAssignBusy(false);
    }
  };

  const openBatchClasses = (b: DeptBatch) => {
    const bid = String(b._id);
    setPickedClasses(new Set(classes.filter((c) => (c.groupIds || []).includes(bid)).map((c) => String(c._id))));
    setBatchClassTarget(b);
  };

  const toggleClassPick = (cid: string) => {
    setPickedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  };

  const saveBatchClasses = async () => {
    if (!batchClassTarget) return;
    setBatchClassBusy(true);
    const bid = String(batchClassTarget._id);
    try {
      const ops: Promise<unknown>[] = [];
      for (const c of classes) {
        const cid = String(c._id);
        const curGroups = (c.groupIds || []).map(String);
        const has = curGroups.includes(bid);
        const want = pickedClasses.has(cid);
        if (want && !has) {
          ops.push(api.patch(`/api/admin/batches/${cid}`, { groupIds: [...curGroups, bid] }));
        } else if (!want && has) {
          ops.push(api.patch(`/api/admin/batches/${cid}`, { groupIds: curGroups.filter((g) => g !== bid) }));
        }
      }
      await Promise.all(ops);
      setBatchClassTarget(null);
      allClassesRes.reload();
      await reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setBatchClassBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!dept) return <Card><Empty>Department not found. This department may have been removed.</Empty></Card>;

  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Departments", href: "/departments" }, { label: dept.name }]}
        title={dept.name}
        sub={`${dept.code ? `${dept.code} · ` : ""}${dept.durationYears}-Year Course · HOD: ${dept.hodName || "Unassigned"}`}
        action={can("departments.manage") && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={openEdit}>Edit department</Button>
            {!isHod && <Button variant="danger" onClick={delDept}><Trash2 className="w-4 h-4" /></Button>}
          </div>
        )}
      />

      {dept.description && (
        <Card className="p-3.5 mb-4 text-xs text-stone">{dept.description}</Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <Stat label="Students" value={students.length} icon={GraduationCap} />
        <Stat label="Batches" value={batches.length} icon={Building2} />
        <Stat label="Classes" value={classes.length} icon={Layers} />
        <Stat label="Teachers" value={teachers.length} icon={Users} />
        <Stat label="Shared Docs" value={docs.length} icon={FileText} />
      </div>

      {/* Department / HOD Analytics Graphs */}
      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <TrendingUp className="size-4 text-brand" /> Viva score trend
            </h2>
            <span className="text-xs text-stone">last 8 weeks</span>
          </div>
          <LineChart
            labels={(data?.analytics?.weeklyTrend || []).map((w) => w.label)}
            series={[{ name: "Avg score", values: (data?.analytics?.weeklyTrend || []).map((w) => w.avg), color: "#4f46e5" }]}
            height={190}
          />
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <Activity className="size-4 text-brand" /> Engagement
            </h2>
            <span className="text-xs text-stone">last 14 days</span>
          </div>
          <BarChart
            labels={(data?.analytics?.daily || []).map((x, i, arr) =>
              i === 0 || i === 4 || i === 8 || i === arr.length - 1
                ? new Date(`${x.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                : ""
            )}
            series={[
              { name: "Vivas", values: (data?.analytics?.daily || []).map((x) => x.vivas), color: "#4f46e5" },
              { name: "AI chats", values: (data?.analytics?.daily || []).map((x) => x.chats), color: "#a1a1aa" },
            ]}
            height={190}
          />
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <Activity className="size-4 text-brand" /> Score distribution
            </h2>
            <span className="text-xs text-stone">{data?.analytics?.vivasTotal ?? 0} vivas</span>
          </div>
          <Donut
            center={data?.analytics?.avgScore != null ? `${data.analytics.avgScore}%` : "—"}
            sub="avg"
            parts={(data?.analytics?.distribution || []).map((b, i) => ({
              label: b.band,
              value: b.count,
              color: ["#4f46e5", "#71717a", "#a1a1aa", "#0f766e", "#09090b"][i % 5],
            }))}
          />
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <BarChart3 className="size-4 text-brand" /> Students by year
            </h2>
            <span className="text-xs text-stone">{dept.durationYears}-year structure</span>
          </div>
          <BarChart
            labels={[...years.map((y) => `${ORDINAL(y)} yr`), "Unassigned"]}
            series={[
              {
                name: "Students",
                values: [...years.map((y) => (studentsByYear.get(String(y)) || []).length), (studentsByYear.get("unassigned") || []).length],
                color: "#4f46e5",
              },
            ]}
            height={190}
          />
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <Building2 className="size-4 text-brand" /> Batch enrollment
            </h2>
            <span className="text-xs text-stone">{batches.length} batches</span>
          </div>
          {batches.length ? (
            <Donut
              center={students.length}
              sub="students"
              parts={batches.slice(0, 5).map((b, i) => ({
                label: b.name,
                value: b.memberCount,
                color: ["#4f46e5", "#0f766e", "#09090b", "#6b5ca5", "#71717a"][i % 5],
              }))}
            />
          ) : (
            <p className="text-xs text-stone">No batches in this department yet.</p>
          )}
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-line mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([
          ["students", `Students by Year (${students.length})`],
          ["batches", `Batches (${batches.length})`],
          ["classes", `Classes (${classes.length})`],
          ["teachers", `Teachers (${teachers.length})`],
          ["docs", `Docs (${docs.length})`],
          ["usage", "Usage"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 transition cursor-pointer ${
              tab === key ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Students by Year Tab */}
      {tab === "students" && (
        <div>
          <div className="inline-flex flex-wrap border border-line text-xs mb-4 bg-paper-2">
            <button
              onClick={() => setYearTab("all")}
              className={`px-3 py-1.5 transition cursor-pointer ${
                yearTab === "all" ? "bg-brand/10 text-brand font-medium" : "text-stone hover:text-char"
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
                  className={`px-3 py-1.5 border-l border-line transition cursor-pointer ${
                    yearTab === String(y) ? "bg-brand/10 text-brand font-medium" : "text-stone hover:text-char"
                  }`}
                >
                  {ORDINAL(y)} Year ({count})
                </button>
              );
            })}
            {(studentsByYear.get("unassigned")?.length || 0) > 0 && (
              <button
                onClick={() => setYearTab("unassigned")}
                className={`px-3 py-1.5 border-l border-line transition cursor-pointer ${
                  yearTab === "unassigned" ? "bg-brand/10 text-brand font-medium" : "text-stone hover:text-char"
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
                <thead>
                  <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="py-3 px-4 font-medium">Student</th>
                    <th className="py-3 px-4 font-medium">Roll No</th>
                    <th className="py-3 px-4 font-medium">Year</th>
                    <th className="py-3 px-4 font-medium">Batches</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleStudents.map((s) => (
                    <tr key={s.email} className="hover:bg-paper/50">
                      <td className="py-3 px-4">
                        <Link href={`/students/${encodeURIComponent(s.email)}`} className="font-medium text-char hover:text-brand">
                          {s.name || s.email}
                        </Link>
                        {s.name && <div className="text-xs text-stone">{s.email}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-stone">{s.rollNo || "—"}</td>
                      <td className="py-3 px-4 text-xs">
                        {s.year ? <Badge tone="brand">{ORDINAL(s.year)} Year</Badge> : <span className="text-stone">—</span>}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {s.batches.length ? s.batches.map((b) => (
                            <Link key={b._id} href={`/students/groups?g=${b._id}`}>
                              <Badge>{b.name}</Badge>
                            </Link>
                          )) : <span className="text-xs text-stone">—</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone={s.status === "active" ? "brand" : "warn"}>{s.status}</Badge>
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
        <div>
          {canManage && (
            <div className="flex justify-end mb-3">
              <Button onClick={() => openAssign("batches")}><Plus className="w-4 h-4" /> Assign batches</Button>
            </div>
          )}
          {!batches.length ? (
            <Card><Empty>No batches in this department yet. Click “Assign batches” to add existing batches.</Empty></Card>
          ) : (
            <Card className="overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="py-3 px-4 font-medium">Batch</th>
                    <th className="py-3 px-4 font-medium w-36">Year</th>
                    <th className="py-3 px-4 font-medium">Classes</th>
                    <th className="py-3 px-4 font-medium w-28">Students</th>
                    {canManage && <th className="py-3 px-4 w-12" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {batches.map((b) => {
                    const bClasses = classes.filter((c) => (c.groupIds || []).includes(String(b._id)));
                    return (
                    <tr key={b._id} className="hover:bg-paper/50">
                      <td className="py-3 px-4">
                        <Link href={`/students/groups?g=${b._id}`} className="font-medium text-char hover:text-brand">
                          {b.name}
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        {canManage ? (
                          <Select
                            value={b.year ? String(b.year) : ""}
                            onChange={async (e) => {
                              await api.patch(`/api/admin/groups/${b._id}`, { year: e.target.value ? Number(e.target.value) : null });
                              allGroupsRes.reload();
                              reload();
                            }}
                            className="py-1 text-xs"
                          >
                            <option value="">—</option>
                            {years.map((y) => <option key={y} value={y}>{ORDINAL(y)} Year</option>)}
                          </Select>
                        ) : b.year ? (
                          <Badge tone="brand">{ORDINAL(b.year)} Year</Badge>
                        ) : (
                          <span className="text-xs text-stone">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {bClasses.map((c) => (
                            <Link key={c._id} href={`/batches/${c._id}`}>
                              <Badge tone="brand">{c.name}</Badge>
                            </Link>
                          ))}
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openBatchClasses(b)}
                              className="text-xs text-brand hover:underline cursor-pointer"
                            >
                              {bClasses.length ? "Edit" : "+ Assign class"}
                            </button>
                          )}
                          {!canManage && !bClasses.length && <span className="text-xs text-stone">—</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-stone tabular-nums">{b.memberCount}</td>
                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={async () => { await api.patch(`/api/admin/groups/${b._id}`, { departmentId: null }); allGroupsRes.reload(); reload(); }}
                            title="Remove from department"
                            className="text-stone hover:text-red-700 cursor-pointer p-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* Classes Tab */}
      {tab === "classes" && (
        <div>
          {canManage && (
            <div className="flex justify-end mb-3">
              <Button onClick={() => openAssign("classes")}><Plus className="w-4 h-4" /> Assign classes</Button>
            </div>
          )}
          {!classes.length ? (
            <Card><Empty>No classes in this department yet. Click “Assign classes” to link classes.</Empty></Card>
          ) : (
            <Card className="overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="py-3 px-4 font-medium">Class</th>
                    <th className="py-3 px-4 font-medium">Code</th>
                    <th className="py-3 px-4 font-medium">Session</th>
                    <th className="py-3 px-4 font-medium">Advisor</th>
                    <th className="py-3 px-4 font-medium w-24">Credits</th>
                    <th className="py-3 px-4 font-medium w-24">Teachers</th>
                    {canManage && <th className="py-3 px-4 w-12" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {classes.map((c) => (
                    <tr key={c._id} className="hover:bg-paper/50">
                      <td className="py-3 px-4">
                        <Link href={`/batches/${c._id}`} className="font-medium text-char hover:text-brand">
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-3 px-4">{c.code ? <Badge>{c.code}</Badge> : <span className="text-xs text-stone">—</span>}</td>
                      <td className="py-3 px-4 text-xs text-stone">{c.year || "—"}</td>
                      <td className="py-3 px-4 text-xs text-stone">{c.advisorName || "—"}</td>
                      <td className="py-3 px-4 text-xs tabular-nums">
                        {c.totalCredits != null ? <Badge tone="brand">{c.totalCredits} cr</Badge> : <span className="text-stone">—</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-stone tabular-nums">{c.teacherCount}</td>
                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={async () => { await api.patch(`/api/admin/batches/${c._id}`, { departmentId: null }); allClassesRes.reload(); reload(); }}
                            title="Remove from department"
                            className="text-stone hover:text-red-700 cursor-pointer p-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* Teachers Tab */}
      {tab === "teachers" && (
        <div>
          {canManage && (
            <div className="flex justify-end mb-3">
              <Button onClick={() => openAssign("teachers")}><Plus className="w-4 h-4" /> Assign teachers</Button>
            </div>
          )}
          {!teachers.length ? (
            <Card><Empty>No teachers assigned to this department yet. Click “Assign teachers” to add faculty.</Empty></Card>
          ) : (
            <Card className="overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="py-3 px-4 font-medium">Teacher</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {teachers.map((t) => (
                    <tr key={t.userId} className="hover:bg-paper/50">
                      <td className="py-3 px-4">
                        <Link href={`/teachers/${t.userId}`} className="font-medium text-char hover:text-brand">
                          {t.name}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-xs text-stone">{t.email}</td>
                      <td className="py-3 px-4">
                        {t.isHod ? (
                          <Badge tone="brand"><ShieldCheck className="w-3 h-3 inline mr-1" />HOD</Badge>
                        ) : (
                          <span className="text-xs text-stone">Faculty</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* Docs Tab */}
      {tab === "docs" && (
        !docs.length ? (
          <Card><Empty>No shared docs yet. Documents shared by teachers to classrooms belonging to batches in this department will appear here.</Empty></Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Document</th>
                  <th className="py-3 px-4 font-medium">Classroom</th>
                  <th className="py-3 px-4 font-medium">Shared By</th>
                  <th className="py-3 px-4 font-medium">Sections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {docs.map((doc) => (
                  <tr key={doc._id} className="hover:bg-paper/50">
                    <td className="py-3 px-4 font-medium text-char flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-brand shrink-0" />
                      {doc.fileName}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">
                      {doc.batchId ? (
                        <Link href={`/batches/${doc.batchId}`} className="hover:text-brand">{doc.classroomName}</Link>
                      ) : doc.classroomName}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">{doc.teacherName}</td>
                    <td className="py-3 px-4 text-xs text-stone">{doc.sectionsCount || "All"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {/* Usage Tab */}
      {tab === "usage" && (
        <UsageView
          url={`/api/admin/departments/${id}/usage`}
          tabs={[
            { kind: "batch", label: "By class" },
            { kind: "group", label: "By batch" },
            { kind: "teacher", label: "By teacher" },
          ]}
          unitHref={(u) =>
            u.kind === "batch" ? `/batches/${u.id}` : u.kind === "group" ? `/students/groups?g=${u.id}` : u.kind === "teacher" ? `/teachers/${u.id}` : null
          }
        />
      )}

      <Modal
        open={assignMode !== null}
        onClose={() => setAssignMode(null)}
        title={assignMode === "batches" ? `Assign batches to ${dept.name}` : assignMode === "classes" ? `Assign classes to ${dept.name}` : `Assign teachers to ${dept.name}`}
      >
        <div className="border border-line max-h-72 overflow-auto divide-y divide-line">
          {assignMode === "batches" && (!(allGroupsRes.data?.groups || []).length ? (
            <Empty>No batches found. Create a batch first under Students → All batches.</Empty>
          ) : (allGroupsRes.data?.groups || []).map((g) => (
            <label key={g._id} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
              <input type="checkbox" checked={picked.has(String(g._id))} onChange={() => togglePick(String(g._id))} className="accent-[var(--color-brand)]" />
              <span className="flex-1 min-w-0 font-medium truncate">{g.name}</span>
              <span className="text-xs text-stone">{g.members.length} students</span>
            </label>
          )))}
          {assignMode === "classes" && (() => {
            const availClasses = (allClassesRes.data?.batches || []).filter((c) => !c.departmentId || c.departmentId === id);
            return !availClasses.length ? (
              <Empty>No unassigned classes available. Each class can belong to only one department.</Empty>
            ) : availClasses.map((c) => (
              <label key={c._id} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
                <input type="checkbox" checked={picked.has(String(c._id))} onChange={() => togglePick(String(c._id))} className="accent-[var(--color-brand)]" />
                <span className="flex-1 min-w-0 font-medium truncate">{c.name}</span>
                {c.code && <Badge>{c.code}</Badge>}
              </label>
            ));
          })()}
          {assignMode === "teachers" && (!allTeachers.length ? (
            <Empty>No teachers found. Invite teachers first.</Empty>
          ) : allTeachers.map((t) => (
            <label key={t.userId} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
              <input type="checkbox" checked={picked.has(String(t.userId))} onChange={() => togglePick(String(t.userId))} className="accent-[var(--color-brand)]" />
              <span className="flex-1 min-w-0">
                <span className="font-medium block truncate">{t.name || t.email}</span>
                <span className="text-xs text-stone truncate block">{t.email}</span>
              </span>
            </label>
          )))}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setAssignMode(null)}>Cancel</Button>
          <Button onClick={saveAssign} disabled={assignBusy}>{assignBusy ? "Saving..." : "Save"}</Button>
        </div>
      </Modal>

      {/* Usage Tab */}
      {tab === "usage" && (
        <UsageView
          url={`/api/admin/departments/${id}/usage`}
          tabs={[
            { kind: "batch", label: "By class" },
            { kind: "group", label: "By batch" },
            { kind: "teacher", label: "By teacher" },
          ]}
          unitHref={(u) =>
            u.kind === "batch" ? `/batches/${u.id}` : u.kind === "group" ? `/students/groups?g=${u.id}` : u.kind === "teacher" ? `/teachers/${u.id}` : null
          }
        />
      )}

      <Modal
        open={batchClassTarget !== null}
        onClose={() => setBatchClassTarget(null)}
        title={`Assign classes for ${batchClassTarget?.name || "batch"}`}
      >
        <div className="border border-line max-h-72 overflow-auto divide-y divide-line">
          {!classes.length ? (
            <Empty>No classes in this department yet. Assign or create a class in this department first.</Empty>
          ) : classes.map((c) => (
            <label key={c._id} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
              <input
                type="checkbox"
                checked={pickedClasses.has(String(c._id))}
                onChange={() => toggleClassPick(String(c._id))}
                className="accent-[var(--color-brand)]"
              />
              <span className="flex-1 min-w-0 font-medium truncate">{c.name}</span>
              {c.code && <Badge>{c.code}</Badge>}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setBatchClassTarget(null)}>Cancel</Button>
          <Button onClick={saveBatchClasses} disabled={batchClassBusy}>{batchClassBusy ? "Saving..." : "Save"}</Button>
        </div>
      </Modal>

      {/* Usage Tab */}
      {tab === "usage" && (
        <UsageView
          url={`/api/admin/departments/${id}/usage`}
          tabs={[
            { kind: "batch", label: "By class" },
            { kind: "group", label: "By batch" },
            { kind: "teacher", label: "By teacher" },
          ]}
          unitHref={(u) =>
            u.kind === "batch" ? `/batches/${u.id}` : u.kind === "group" ? `/students/groups?g=${u.id}` : u.kind === "teacher" ? `/teachers/${u.id}` : null
          }
        />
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
            <Select value={form.hodId} disabled={isHod} onChange={(e) => setForm({ ...form, hodId: e.target.value })}>{/* Suggested by Claude: only admins change the HOD */}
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
