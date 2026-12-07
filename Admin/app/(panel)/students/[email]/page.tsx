"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, Layers, UsersRound, School, Mic, ClipboardList, TrendingUp, TrendingDown, CalendarClock, Building2 } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet } from "@/lib/admin";
import { Card, Spinner, ErrorNote, Empty, Badge, Table, Stat, Select, Button, Input } from "@/components/ui";

type Detail = {
  student: { email: string; name: string; profilePicture: string | null; hasAccount: boolean; accountSince: string | null; rollNo: string; departmentId: string | null; departmentName: string | null; year: number | null; status: "invited" | "active"; inDirectory: boolean; invitedAt: string | null; joinedAt: string | null; source: string | null };
  stats: { vivasAssigned: number; vivasCompleted: number; vivaAvg: number | null; homeworkAssigned: number; homeworkSubmitted: number; homeworkMissing: number; lastActive: string | null };
  groups: { _id: string; name: string; members: number }[];
  batches: { _id: string; name: string; code: string; advisor: string | null }[];
  classrooms: { _id: string; name: string; batchId?: string | null; teacherId?: string | null; teacher: string; archived: boolean; members: number }[];
  vivas: { _id: string; title: string; doc: string; section: string; difficulty: string; teacher: string; dueAt: string | null; status: string; score: number | null; completedAt: string | null }[];
  practice: { _id: string; doc: string; score: number | null; completedAt: string }[];
  homework: { _id: string; title: string; teacher: string; dueAt: string | null; maxMarks: number; status: string; marks: number | null; submittedAt: string | null }[];
  topics: { weakest: { topic: string; score: number; attempts: number }[]; strongest: { topic: string; score: number; attempts: number }[] };
};

const d = (x: string | null) => (x ? new Date(x).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "—");
const tone = (p: number | null) => (p == null ? "text-stone" : p >= 85 ? "text-green-700" : p >= 70 ? "text-char" : p >= 50 ? "text-amber-700" : "text-red-700");
const STATUS: Record<string, { label: string; t: "neutral" | "brand" | "warn" }> = {
  completed: { label: "Completed", t: "brand" }, in_progress: { label: "In progress", t: "neutral" }, not_started: { label: "Not started", t: "neutral" },
  missed: { label: "Missed", t: "warn" }, graded: { label: "Graded", t: "brand" }, submitted: { label: "Submitted", t: "neutral" },
  pending: { label: "Pending", t: "neutral" }, missing: { label: "Missing", t: "warn" },
};
type Tab = "overview" | "vivas" | "homework" | "classes";

export default function StudentDetail({ params }: { params: Promise<{ email: string }> }) {
  const email = decodeURIComponent(use(params).email);
  const { can } = useAdmin();
  const { departments } = useDepartments();
  const { data, loading, error, reload } = useGet<Detail>(`/api/admin/students/${encodeURIComponent(email)}/detail`);
  const [tab, setTab] = useState<Tab>("overview");
  const [saving, setSaving] = useState(false);

  const updateMeta = async (patch: { departmentId?: string | null; year?: number | null; rollNo?: string }) => {
    setSaving(true);
    try {
      await api.patch(`/api/admin/students/${encodeURIComponent(email)}`, patch);
      await reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;
  if (error || !data) return <><Back /><ErrorNote>{error}</ErrorNote></>;
  const { student: s, stats } = data;

  const tiles = [
    { label: "Viva average", value: stats.vivaAvg == null ? "—" : `${stats.vivaAvg}%`, icon: Mic, cls: tone(stats.vivaAvg) },
    { label: "Vivas completed", value: `${stats.vivasCompleted} / ${stats.vivasAssigned}`, icon: Mic },
    { label: "Assignments submitted", value: `${stats.homeworkSubmitted} / ${stats.homeworkAssigned}`, icon: ClipboardList },
    { label: "Missing assignments", value: stats.homeworkMissing, icon: ClipboardList, cls: stats.homeworkMissing ? "text-red-700" : "" },
  ];

  return (
    <>
      <Back />
      <Card className="p-6 mb-4">
        <div className="flex flex-wrap items-start gap-4">
          {s.profilePicture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={s.profilePicture} alt="" className="size-16 rounded-full" />
            : <span className="size-16 rounded-full bg-brand/10 text-brand text-xl font-semibold grid place-items-center">{(s.name || s.email)[0].toUpperCase()}</span>}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{s.name || s.email.split("@")[0]}</h1>
              <Badge tone={s.status === "active" ? "brand" : "warn"}>{s.status === "active" ? "Active" : "Invited"}</Badge>
              {s.source === "join_request" && <Badge>Joined by request</Badge>}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1.5 text-sm text-stone">
              <span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" />{s.email}</span>
              {s.rollNo && <span>Roll no. {s.rollNo}</span>}
              <span className="inline-flex items-center gap-1.5"><CalendarClock className="size-3.5" />Last active {d(stats.lastActive)}</span>
            </div>
            <p className="text-xs text-stone mt-2">
              {s.hasAccount ? `Synexis account since ${d(s.accountSince)}` : "No Synexis account yet"} · {s.inDirectory ? `added ${d(s.invitedAt)}` : "Only in a teacher's classroom (not in your student list)"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-5 pt-5 border-t border-line">
          {s.departmentId && (
            <Link href={`/departments/${s.departmentId}`}>
              <Badge tone="brand"><Building2 className="size-3 mr-1" />{s.departmentName || "Department"}</Badge>
            </Link>
          )}
          {s.year && <Badge tone="brand">{s.year === 1 ? "1st" : s.year === 2 ? "2nd" : s.year === 3 ? "3rd" : `${s.year}th`} Year</Badge>}
          {data.batches.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge tone="brand"><Layers className="size-3 mr-1" />{b.name}</Badge></Link>)}
          {data.groups.map((g) => <Link key={g._id} href={`/students/groups?g=${g._id}`}><Badge><UsersRound className="size-3 mr-1" />{g.name}</Badge></Link>)}
          {!s.departmentId && !data.batches.length && !data.groups.length && <span className="text-xs text-stone">Not in any department, class or batch</span>}
        </div>
        {can("students.manage") && s.inDirectory && (
          <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-line text-xs">
            <span className="text-stone font-medium">Roll no., Dept & Year:</span>
            <div className="w-32 shrink-0">
              <Input
                key={`${s.email}:${s.rollNo}`}
                defaultValue={s.rollNo || ""}
                placeholder="Roll no."
                disabled={saving}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== (s.rollNo || "")) updateMeta({ rollNo: v });
                }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                className="py-1 text-xs"
              />
            </div>
            <div className="w-48 shrink-0">
              <Select
                value={s.departmentId || ""}
                disabled={saving}
                onChange={(e) => updateMeta({ departmentId: e.target.value || null })}
                className="py-1"
              >
                <option value="">No department</option>
                {departments.map((dep) => <option key={dep._id} value={dep._id}>{dep.name}</option>)}
              </Select>
            </div>
            <div className="w-32 shrink-0">
              <Select
                value={s.year ? String(s.year) : ""}
                disabled={saving}
                onChange={(e) => updateMeta({ year: e.target.value ? Number(e.target.value) : null })}
                className="py-1"
              >
                <option value="">No year</option>
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
                <option value="5">5th Year</option>
              </Select>
            </div>
            {saving && <span className="text-stone">Saving…</span>}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {tiles.map(({ label, value, icon: I, cls }) => (
          <Stat key={label} label={label} value={value} icon={I} className={cls} />
        ))}
      </div>

      <div className="flex gap-6 border-b border-line mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([["overview", "Overview"], ["vivas", `Vivas (${data.vivas.length})`], ["homework", `Assignments (${data.homework.length})`], ["classes", `Classes (${data.classrooms.length})`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>{l}</button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid lg:grid-cols-2 gap-4">
          <TopicCard title="Needs work" icon={TrendingDown} rows={data.topics.weakest} empty="No viva answers yet." />
          <TopicCard title="Strongest topics" icon={TrendingUp} rows={data.topics.strongest} empty="No viva answers yet." />
          <Card className="lg:col-span-2">
            <h3 className="font-label font-semibold px-5 py-4 border-b border-line">Recent activity</h3>
            {(() => {
              const items = [
                ...data.vivas.filter((v) => v.completedAt).map((v) => ({ at: v.completedAt!, text: `Completed viva “${v.title}”`, score: v.score })),
                ...data.practice.map((p) => ({ at: p.completedAt, text: `Practice viva on ${p.doc}`, score: p.score })),
                ...data.homework.filter((h) => h.submittedAt).map((h) => ({ at: h.submittedAt!, text: `Submitted “${h.title}”`, score: h.marks != null ? Math.round((h.marks / h.maxMarks) * 100) : null })),
              ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 10);
              return !items.length ? <Empty>No activity yet.</Empty> : (
                <ul className="divide-y divide-line">
                  {items.map((i, n) => (
                    <li key={n} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{i.text}</span>
                      <span className="flex items-center gap-4 shrink-0">
                        {i.score != null && <span className={`tabular-nums font-medium ${tone(i.score)}`}>{i.score}%</span>}
                        <span className="text-xs text-stone w-24 text-right">{d(i.at)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </Card>
        </div>
      )}

      {tab === "vivas" && (
        <Card>
          {!data.vivas.length ? <Empty>No vivas assigned.</Empty> : (
            <Table head={["Viva", "Teacher", "Due", "Status", "Score"]}>
              {data.vivas.map((v) => (
                <tr key={v._id} className="hover:bg-paper/50">
                  <td className="px-5 py-3"><p className="font-medium">{v.title}</p><p className="text-xs text-stone">{[v.doc, v.section].filter(Boolean).join(" · ")} · {v.difficulty}</p></td>
                  <td className="px-5 py-3 text-stone">{v.teacher}</td>
                  <td className="px-5 py-3 text-stone">{d(v.dueAt)}</td>
                  <td className="px-5 py-3"><Badge tone={STATUS[v.status]?.t}>{STATUS[v.status]?.label || v.status}</Badge></td>
                  <td className={`px-5 py-3 text-right tabular-nums font-medium ${tone(v.score)}`}>{v.score == null ? "—" : `${v.score}%`}</td>
                </tr>
              ))}
            </Table>
          )}
          {!!data.practice.length && <p className="px-5 py-3 border-t border-line text-xs text-stone">{data.practice.length} practice viva(s) outside assignments are counted in the average.</p>}
        </Card>
      )}

      {tab === "homework" && (
        <Card>
          {!data.homework.length ? <Empty>No assignments.</Empty> : (
            <Table head={["Assignment", "Teacher", "Due", "Status", "Marks"]}>
              {data.homework.map((h) => (
                <tr key={h._id} className="hover:bg-paper/50">
                  <td className="px-5 py-3 font-medium">{h.title}</td>
                  <td className="px-5 py-3 text-stone">{h.teacher}</td>
                  <td className="px-5 py-3 text-stone">{d(h.dueAt)}</td>
                  <td className="px-5 py-3"><Badge tone={STATUS[h.status]?.t}>{STATUS[h.status]?.label}</Badge></td>
                  <td className="px-5 py-3 text-right tabular-nums">{h.marks == null ? "—" : `${h.marks} / ${h.maxMarks}`}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "classes" && (
        <Card>
          {!data.classrooms.length ? <Empty>Not in any teacher&apos;s classroom.</Empty> : (
            <Table head={["Classroom", "Teacher", "Students"]}>
              {data.classrooms.map((c) => (
                <tr key={c._id} className="hover:bg-paper/50">
                  <td className="px-5 py-3 font-medium">
                    {c.batchId ? (
                      <Link href={`/batches/${c.batchId}`} className="hover:text-brand hover:underline">{c.name}</Link>
                    ) : c.name}
                  </td>
                  <td className="px-5 py-3 text-stone">
                    {c.teacherId ? (
                      <Link href={`/teachers/${c.teacherId}`} className="hover:text-brand hover:underline">{c.teacher}</Link>
                    ) : c.teacher}
                  </td>
                  <td className="px-5 py-3 text-stone tabular-nums">{c.members}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </>
  );
}

function Back() {
  return <Link href="/students" className="inline-flex items-center gap-1 text-sm text-stone hover:text-char mb-4"><ArrowLeft className="size-4" /> Students</Link>;
}

function TopicCard({ title, icon: I, rows, empty }: { title: string; icon: typeof School; rows: { topic: string; score: number; attempts: number }[]; empty: string }) {
  return (
    <Card className="p-5">
      <h3 className="font-label font-semibold mb-4 flex items-center gap-2"><I className="size-4 text-stone" />{title}</h3>
      {!rows.length ? <p className="text-sm text-stone">{empty}</p> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.topic}>
              <div className="flex justify-between text-sm mb-1"><span className="truncate pr-3">{r.topic}</span><span className={`tabular-nums font-medium ${tone(r.score)}`}>{r.score}%</span></div>
              <div className="h-1.5 bg-line"><div className="h-full bg-brand" style={{ width: `${r.score}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
