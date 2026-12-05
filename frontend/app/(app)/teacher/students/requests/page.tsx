"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Send, Clock, CheckCircle2, XCircle, UserX } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, Empty, errMsg } from "@/components/teacher/classrooms";
import CodeRequests from "@/components/teacher/CodeRequests";
import { useTeacherPolicy } from "@/lib/teacherPolicy";

type Status = "pending" | "accepted" | "declined";
type Invite = { email: string; name: string; classId: string; className: string; archived: boolean; status: Status; sentAt: string; respondedAt: string | null; hasAccount: boolean };

const META: Record<Status, { label: string; cls: string; Icon: typeof Clock }> = {
  pending: { label: "Pending", cls: "bg-[#d39b3a]/12 text-[#9a6a17] border-[#d39b3a]/40", Icon: Clock },
  accepted: { label: "Joined", cls: "bg-[#2f6f6a]/10 text-[#2f6f6a] border-[#2f6f6a]/30", Icon: CheckCircle2 },
  declined: { label: "Declined", cls: "bg-rust/10 text-rust border-rust/40", Icon: XCircle },
};
const ago = (d: string) => {
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 6e4);
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};

export default function JoinRequestsPage() {
  const policy = useTeacherPolicy();
  if (!policy.loading && !policy.independent)
    return <div className="w-full px-5 lg:px-7 py-5"><Empty title="Not available here">Join requests are handled by your institution. Switch to your Personal workspace to manage your own requests.</Empty></div>;
  return <JoinRequestsInner />;
}

function JoinRequestsInner() {
  const [rows, setRows] = useState<Invite[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<Status | "all">("status", "pending");
  const [cls, setCls] = useState("");
  const [q, setQ] = useState("");
  const [sending, setSending] = useState("");

  const load = () => api.get("/api/teacher/invites").then((r) => setRows(r.data.invites)).catch((e) => { setError(errMsg(e, "Couldn't load invitations")); setRows([]); });
  useEffect(() => { load(); }, []);

  const classes = useMemo(() => [...new Map((rows || []).map((r) => [r.classId, r.className])).entries()], [rows]);
  const count = (s: Status) => (rows || []).filter((r) => r.status === s && (!cls || r.classId === cls)).length;

  // one row per student, chips per classroom
  const students = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const map = new Map<string, { email: string; name: string; hasAccount: boolean; items: Invite[] }>();
    for (const r of rows || []) {
      if (cls && r.classId !== cls) continue;
      if (qq && !`${r.name} ${r.email}`.toLowerCase().includes(qq)) continue;
      const s = map.get(r.email) || { email: r.email, name: r.name, hasAccount: r.hasAccount || r.status === "accepted", items: [] };
      if (r.hasAccount || r.status === "accepted") s.hasAccount = true;
      s.items.push(r); map.set(r.email, s);
    }
    return [...map.values()]
      .map((s) => ({ ...s, shown: tab === "all" ? s.items : s.items.filter((i) => i.status === tab) }))
      .filter((s) => s.shown.length)
      .sort((a, b) => b.shown.length - a.shown.length || a.email.localeCompare(b.email));
  }, [rows, cls, q, tab]);

  const resend = async (r: Invite) => {
    const key = `${r.email}|${r.classId}`;
    setSending(key);
    try { await api.post("/api/teacher/invites/resend", { email: r.email, classId: r.classId }); await load(); }
    catch (e) { setError(errMsg(e, "Couldn't resend")); } finally { setSending(""); }
  };

  if (!rows) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: "Join requests" }]}
        title="Join requests" sub="Students asking to join you with your code, and the status of the invitations you've sent." />
      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}

      <CodeRequests />

      <h2 className="font-label font-semibold pt-2">Invitations you sent</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Pending" value={count("pending")} />
        <Stat label="Declined" value={count("declined")} />
        <Stat label="Joined" value={count("accepted")} />
        <Stat label="Students waiting" value={new Set((rows || []).filter((r) => r.status === "pending" && (!cls || r.classId === cls)).map((r) => r.email)).size} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["pending", "declined", "accepted", "all"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`font-label text-xs rounded-lg border px-3 py-1.5 cursor-pointer ${tab === t ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust"}`}>
            {t === "all" ? "All" : META[t].label}{t !== "all" && ` · ${count(t)}`}
          </button>
        ))}
        <select value={cls} onChange={(e) => setCls(e.target.value)} className="ml-auto rounded-lg border border-line bg-paper-2 px-3 py-1.5 text-sm outline-none focus:border-rust cursor-pointer">
          <option value="">All classrooms</option>
          {classes.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
        <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-1.5 w-60 focus-within:border-rust">
          <Search size={13} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student…" className="bg-transparent outline-none text-sm w-full" />
        </label>
      </div>

      {!students.length ? (
        <Empty title={tab === "pending" ? "No pending invitations" : "Nothing here"}>{tab === "pending" ? "Every invited student has responded." : "Try another filter."}</Empty>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left font-label text-[11px] text-stone uppercase tracking-wide">
              <tr><th className="px-5 py-3 font-normal w-[32%]">Student</th><th className="px-5 py-3 font-normal">Classrooms</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {students.map((s) => (
                <tr key={s.email} className="align-top">
                  <td className="px-5 py-3">
                    <Link href={`/teacher/students/${encodeURIComponent(s.email)}`} className="font-medium hover:text-rust">{s.name || s.email.split("@")[0]}</Link>
                    <p className="text-xs text-stone truncate">{s.email}</p>
                    {!s.hasAccount && <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#9a6a17]"><UserX size={11} /> No Synexis account yet</p>}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-2">
                      {s.shown.map((r) => {
                        const M = META[r.status];
                        const key = `${r.email}|${r.classId}`;
                        return (
                          <span key={r.classId} className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${M.cls}`}
                            title={`${M.label} · invited ${ago(r.sentAt)}${r.respondedAt ? ` · responded ${ago(r.respondedAt)}` : ""}`}>
                            <M.Icon size={12} />
                            <Link href={`/teacher/classrooms/${r.classId}`} className="font-medium hover:underline">{r.className}</Link>
                            <span className="opacity-70">{r.respondedAt ? ago(r.respondedAt) : ago(r.sentAt)}</span>
                            {r.status !== "accepted" && (
                              <button onClick={() => resend(r)} disabled={sending === key} className="inline-flex items-center gap-1 rounded border border-current/30 px-1.5 py-0.5 hover:bg-white/60 cursor-pointer disabled:opacity-40">
                                {sending === key ? <Loader size={10} /> : <Send size={10} />} Resend
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
