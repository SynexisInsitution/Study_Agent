"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Building2, FileText, GraduationCap, Layers, Radio, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { Empty, PageHeader, btn } from "@/components/teacher/classrooms";

type DeptSummary = { _id: string; name: string; code: string; durationYears: number };
type DeptInfo = DeptSummary & { description?: string; hodName?: string | null };
type DeptStudent = {
  email: string; name: string; rollNo: string; status: string; year: number | null;
  batches: { _id: string; name: string; year: number | null }[];
  classes: { _id: string; name: string }[];
};
type DeptBatch = { _id: string; name: string; year: number | null; memberCount: number };
type DeptClass = {
  _id: string; name: string; code: string; year: string;
  advisorId: string | null; advisorName: string | null;
  teacherCount: number; totalCredits: number | null; studentCount: number;
};
type DeptTeacher = {
  userId: string; name: string; email: string; isHod: boolean;
  classes: { _id: string; name: string; isAdvisor: boolean }[];
};
type DeptDoc = {
  _id: string; fileId: string; fileName: string; uploadedAt: string;
  classroomName: string; batchId: string | null; teacherName: string; sectionsCount: number;
};
type DeptLive = {
  sessionId: string; title: string; fileName: string; difficulty: string;
  studentEmail: string; studentName: string; teacherName: string;
  answered: number; totalQuestions: number; totalScore: number; maxScore: number;
  tabSwitches: number; fullscreenExits: number; updatedAt: string;
};

type DeptResp = {
  departments: DeptSummary[];
  department: DeptInfo;
  students: DeptStudent[];
  batches: DeptBatch[];
  classes: DeptClass[];
  teachers: DeptTeacher[];
  docs: DeptDoc[];
  live: DeptLive[];
};

type Tab = "students" | "classes" | "teachers" | "batches" | "live" | "docs";
const ORDINAL = (y: number) => (y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : `${y}th`);

function DepartmentInner() {
  const params = useSearchParams();
  const router = useRouter();
  const urlTab = (params.get("tab") || "students") as Tab;
  const tab: Tab = ["students", "classes", "teachers", "batches", "live", "docs"].includes(urlTab) ? urlTab : "students";

  const [deptId, setDeptId] = useState<string>("");
  const [data, setData] = useState<DeptResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [yearTab, setYearTab] = useState<string>("all");
  const [q, setQ] = useState("");

  const load = useCallback(async (id?: string) => {
    setLoading(true);
    setErr(null);
    try {
      const target = id ?? deptId;
      const { data: res } = await api.get<DeptResp>(target ? `/api/teacher/department?deptId=${target}` : "/api/teacher/department");
      setData(res);
      if (!deptId && res.department?._id) setDeptId(res.department._id);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to load department";
      setErr(msg);
    } finally {
      setLoading(false);
    }
  }, [deptId]);

  useEffect(() => { load(); }, [load]);

  const setTab = (next: Tab) => {
    router.replace(next === "students" ? "/teacher/department" : `/teacher/department?tab=${next}`);
  };

  const dept = data?.department;
  const years = useMemo(() => Array.from({ length: dept?.durationYears || 4 }, (_, i) => i + 1), [dept?.durationYears]);

  const studentsByYear = useMemo(() => {
    const map = new Map<string, DeptStudent[]>();
    for (const y of years) map.set(String(y), []);
    map.set("unassigned", []);
    for (const s of data?.students || []) {
      const key = s.year && s.year >= 1 && s.year <= (dept?.durationYears || 4) ? String(s.year) : "unassigned";
      map.get(key)?.push(s);
    }
    return map;
  }, [data?.students, years, dept?.durationYears]);

  const visibleStudents = useMemo(() => {
    const list = yearTab === "all" ? (data?.students || []) : (studentsByYear.get(yearTab) || []);
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter((x) => x.name.toLowerCase().includes(s) || x.email.toLowerCase().includes(s) || (x.rollNo || "").toLowerCase().includes(s));
  }, [data?.students, yearTab, studentsByYear, q]);

  if (loading && !data) return <div className="py-16 flex justify-center"><Loader /></div>;
  if (err && !data) return <Empty title="Department unavailable">{err}</Empty>;
  if (!data || !dept) return null;

  const tiles = [
    { label: "Students", value: data.students.length, icon: GraduationCap },
    { label: "Classes", value: data.classes.length, icon: Layers },
    { label: "Teachers", value: data.teachers.length, icon: Users },
    { label: "Batches", value: data.batches.length, icon: Building2 },
    { label: "Live now", value: data.live.length, icon: Radio },
    { label: "Shared docs", value: data.docs.length, icon: FileText },
  ];

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "My Dept" }]}
        title={dept.name}
        sub={`${dept.code ? `${dept.code} · ` : ""}${dept.durationYears}-Year Course · Head of Department`}
        actions={
          <div className="flex items-center gap-2">
            {data.departments.length > 1 && (
              <select
                value={dept._id}
                onChange={(e) => { setDeptId(e.target.value); load(e.target.value); }}
                className="border border-line bg-white rounded-lg px-3 py-2 text-sm text-char outline-none"
              >
                {data.departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            )}
            <button type="button" onClick={() => load()} className={btn.ghost}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        }
      />

      {/* Summary tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {tiles.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white border border-line rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-stone">
              <span>{label}</span>
              <Icon size={14} className="text-rust" />
            </div>
            <div className="text-2xl font-semibold text-char mt-1.5 tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-line overflow-x-auto [scrollbar-width:none]">
        {([
          ["students", `Students (${data.students.length})`],
          ["classes", `Classes (${data.classes.length})`],
          ["teachers", `Teachers (${data.teachers.length})`],
          ["batches", `Batches (${data.batches.length})`],
          ["live", `Live (${data.live.length})`],
          ["docs", `Docs (${data.docs.length})`],
        ] as [Tab, string][]).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 transition cursor-pointer ${
              tab === k ? "border-rust text-char font-medium" : "border-transparent text-stone hover:text-char"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {/* Students by Year */}
      {tab === "students" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex flex-wrap border border-line text-xs bg-white rounded-lg overflow-hidden">
              <button
                onClick={() => setYearTab("all")}
                className={`px-3 py-1.5 cursor-pointer ${yearTab === "all" ? "bg-rust/10 text-rust font-medium" : "text-stone hover:text-char"}`}
              >
                All ({data.students.length})
              </button>
              {years.map((y) => (
                <button
                  key={y}
                  onClick={() => setYearTab(String(y))}
                  className={`px-3 py-1.5 border-l border-line cursor-pointer ${
                    yearTab === String(y) ? "bg-rust/10 text-rust font-medium" : "text-stone hover:text-char"
                  }`}
                >
                  {ORDINAL(y)} Year ({studentsByYear.get(String(y))?.length || 0})
                </button>
              ))}
              {(studentsByYear.get("unassigned")?.length || 0) > 0 && (
                <button
                  onClick={() => setYearTab("unassigned")}
                  className={`px-3 py-1.5 border-l border-line cursor-pointer ${
                    yearTab === "unassigned" ? "bg-rust/10 text-rust font-medium" : "text-stone hover:text-char"
                  }`}
                >
                  Unassigned ({studentsByYear.get("unassigned")?.length || 0})
                </button>
              )}
            </div>
            <div className="relative flex-1 min-w-[200px] max-w-xs ml-auto">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, email or roll no..."
                className="w-full border border-line bg-white rounded-lg pl-8 pr-3 py-1.5 text-sm text-char outline-none focus:border-rust"
              />
            </div>
          </div>

          {!visibleStudents.length ? (
            <Empty title="No students in this view">Students assigned to this department or its batches will appear here.</Empty>
          ) : (
            <div className="bg-white border border-line rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="py-3 px-4 font-medium">Student</th>
                    <th className="py-3 px-4 font-medium">Roll No</th>
                    <th className="py-3 px-4 font-medium">Year</th>
                    <th className="py-3 px-4 font-medium">Batches</th>
                    <th className="py-3 px-4 font-medium">Classes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleStudents.map((s) => (
                    <tr key={s.email} className="hover:bg-paper/50">
                      <td className="py-3 px-4">
                        <Link href={`/teacher/students/${encodeURIComponent(s.email)}`} className="font-medium text-char hover:text-rust">
                          {s.name || s.email}
                        </Link>
                        {s.name && <div className="text-xs text-stone">{s.email}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-stone">{s.rollNo || "—"}</td>
                      <td className="py-3 px-4 text-xs">
                        {s.year ? <span className="inline-block px-2 py-0.5 rounded-full bg-rust/10 text-rust font-medium">{ORDINAL(s.year)} Year</span> : <span className="text-stone">—</span>}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {s.batches.length ? s.batches.map((b) => (
                            <span key={b._id} className="px-2 py-0.5 text-xs rounded-full bg-paper border border-line text-char">{b.name}</span>
                          )) : <span className="text-xs text-stone">—</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {s.classes.length ? s.classes.map((c) => (
                            <Link key={c._id} href={`/teacher/department/classes/${c._id}`} className="px-2 py-0.5 text-xs rounded-full bg-rust/10 text-rust hover:underline">
                              {c.name}
                            </Link>
                          )) : <span className="text-xs text-stone">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Classes (HOD can open any class!) */}
      {tab === "classes" && (
        !data.classes.length ? (
          <Empty title="No classes in this department">Classes linked to this department or its batches will appear here.</Empty>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Class</th>
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Session</th>
                  <th className="py-3 px-4 font-medium">Advisor</th>
                  <th className="py-3 px-4 font-medium">Credits</th>
                  <th className="py-3 px-4 font-medium">Students</th>
                  <th className="py-3 px-4 font-medium text-right">Visit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.classes.map((c) => (
                  <tr key={c._id} className="hover:bg-paper/50">
                    <td className="py-3 px-4 font-medium">
                      <Link href={`/teacher/department/classes/${c._id}`} className="text-char hover:text-rust hover:underline">
                        {c.name}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">{c.code || "—"}</td>
                    <td className="py-3 px-4 text-xs text-stone">{c.year || "—"}</td>
                    <td className="py-3 px-4 text-xs text-stone">{c.advisorName || "—"}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">
                      {c.totalCredits != null ? <span className="px-2 py-0.5 rounded-full bg-rust/10 text-rust font-medium">{c.totalCredits} cr</span> : "—"}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone tabular-nums">{c.studentCount}</td>
                    <td className="py-3 px-4 text-right">
                      <Link href={`/teacher/department/classes/${c._id}`} className="text-xs font-medium text-rust hover:underline">
                        Open class →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Teachers under HOD */}
      {tab === "teachers" && (
        !data.teachers.length ? (
          <Empty title="No teachers in this department">Teachers assigned to this department or teaching its classes will appear here.</Empty>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Teacher</th>
                  <th className="py-3 px-4 font-medium">Email</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Classes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.teachers.map((t) => (
                  <tr key={t.userId} className="hover:bg-paper/50">
                    <td className="py-3 px-4">
                      <Link href={`/teacher/teachers/${t.userId}`} className="font-medium text-char hover:text-rust">
                        {t.name}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">{t.email}</td>
                    <td className="py-3 px-4 text-xs">
                      {t.isHod ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rust/10 text-rust font-medium">
                          <ShieldCheck size={12} /> HOD
                        </span>
                      ) : (
                        <span className="text-stone">Faculty</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {t.classes.length ? t.classes.map((c) => (
                          <Link key={c._id} href={`/teacher/department/classes/${c._id}`} className="px-2 py-0.5 text-xs rounded-full bg-paper border border-line text-char hover:border-rust">
                            {c.name}{c.isAdvisor ? " (FA)" : ""}
                          </Link>
                        )) : <span className="text-xs text-stone">—</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Batches */}
      {tab === "batches" && (
        !data.batches.length ? (
          <Empty title="No batches in this department">Batches assigned to this department will appear here.</Empty>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Batch</th>
                  <th className="py-3 px-4 font-medium">Year</th>
                  <th className="py-3 px-4 font-medium">Students</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.batches.map((b) => (
                  <tr key={b._id} className="hover:bg-paper/50">
                    <td className="py-3 px-4 font-medium text-char">{b.name}</td>
                    <td className="py-3 px-4 text-xs">
                      {b.year ? <span className="px-2 py-0.5 rounded-full bg-rust/10 text-rust font-medium">{ORDINAL(b.year)} Year</span> : <span className="text-stone">—</span>}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone tabular-nums">{b.memberCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Live sessions across department */}
      {tab === "live" && (
        !data.live.length ? (
          <Empty title="No live sessions right now">Any active viva or live assessment across your department will appear here in real time.</Empty>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Student</th>
                  <th className="py-3 px-4 font-medium">Session</th>
                  <th className="py-3 px-4 font-medium">Teacher</th>
                  <th className="py-3 px-4 font-medium">Progress</th>
                  <th className="py-3 px-4 font-medium">Alerts</th>
                  <th className="py-3 px-4 font-medium text-right">Monitor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.live.map((s) => (
                  <tr key={s.sessionId} className="hover:bg-paper/50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-char">{s.studentName}</div>
                      <div className="text-xs text-stone">{s.studentEmail}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-char">{s.title}</div>
                      <div className="text-xs text-stone">{s.fileName}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">{s.teacherName}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{s.answered}/{s.totalQuestions} · {s.totalScore}/{s.maxScore}</td>
                    <td className="py-3 px-4 text-xs text-stone">
                      {s.tabSwitches > 0 || s.fullscreenExits > 0 ? `${s.tabSwitches} tab · ${s.fullscreenExits} fs` : "Clean"}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link href="/teacher/live" className="text-xs font-medium text-rust hover:underline">Open Live →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Docs shared with department batches/classes */}
      {tab === "docs" && (
        !data.docs.length ? (
          <Empty title="No shared docs yet">Documents shared to classrooms in this department will appear here.</Empty>
        ) : (
          <div className="bg-white border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="py-3 px-4 font-medium">Document</th>
                  <th className="py-3 px-4 font-medium">Classroom</th>
                  <th className="py-3 px-4 font-medium">Shared By</th>
                  <th className="py-3 px-4 font-medium">Sections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.docs.map((doc) => (
                  <tr key={doc._id} className="hover:bg-paper/50">
                    <td className="py-3 px-4 font-medium text-char flex items-center gap-2">
                      <BookOpen size={14} className="text-rust shrink-0" /> {doc.fileName}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">
                      {doc.batchId ? <Link href={`/teacher/batches/${doc.batchId}`} className="hover:text-rust">{doc.classroomName}</Link> : doc.classroomName}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone">{doc.teacherName}</td>
                    <td className="py-3 px-4 text-xs text-stone">{doc.sectionsCount || "All"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}

export default function TeacherDepartmentPage() {
  return <Suspense fallback={<div className="py-16 flex justify-center"><Loader /></div>}><DepartmentInner /></Suspense>;
}
