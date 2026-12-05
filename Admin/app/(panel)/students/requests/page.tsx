"use client";

import { useState } from "react";
import { Check, X, Copy, RefreshCw, UserCheck } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Group } from "@/lib/admin";
import { Card, PageHeader, Button, Select, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

type Req = { _id: string; name: string; email: string; role: "student" | "teacher"; message: string; status: string; createdAt: string; decidedAt: string | null };
type Tab = "pending" | "approved" | "rejected";

// Students who asked to join with the institution's join code
export default function RequestsPage() {
  const { can, me } = useAdmin();
  const manage = can("students.manage") && me.role.key !== "faculty_advisor";
  const [tab, setTab] = useState<Tab>("pending");
  const [who, setWho] = useState<"" | "student" | "teacher">("");
  const { data, loading, error, reload } = useGet<{ requests: Req[]; counts: Record<string, number> }>(`/api/admin/join-requests?status=${tab}${who ? `&role=${who}` : ""}`);
  const code = useGet<{ joinCode: string }>("/api/admin/join-code");
  const groups = useGet<{ groups: Group[] }>("/api/admin/groups");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [groupId, setGroupId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const rows = data?.requests || [];
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r._id));

  const decide = async (ids: string[], decision: "approve" | "reject") => {
    setMsg(null);
    try {
      const { data } = await api.post("/api/admin/join-requests/decide", { ids, decision, groupId: decision === "approve" ? groupId || undefined : undefined });
      setMsg(`${decision === "approve" ? "Approved" : "Rejected"} ${data.count} request(s)`);
      setSel(new Set()); reload();
    } catch (e) { setMsg(errMsg(e)); }
  };

  const copy = async () => {
    if (!code.data) return;
    await navigator.clipboard.writeText(code.data.joinCode).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <PageHeader title="Join requests" sub="Students and teachers who asked to join with your institution's code. Approved students go to your student list (optionally into a group); approved teachers start working under your institution." />

      <Card className="p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-stone uppercase tracking-wide">Institution join code</p>
          <p className="font-label text-3xl font-bold tracking-[0.25em] mt-1">{code.data?.joinCode || "······"}</p>
          <p className="text-xs text-stone mt-1">Share it with students and teachers — they enter it in Synexis (at sign-up or later) to request to join.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={copy}><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</Button>
          {manage && (
            <Button variant="ghost" onClick={async () => { if (confirm("Generate a new code? The old one stops working.")) { await api.post("/api/admin/join-code/regenerate"); code.reload(); } }}>
              <RefreshCw className="size-4" /> New code
            </Button>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-2">
        <div className="flex border border-line text-sm">
          {([["", "Everyone"], ["student", "Students"], ["teacher", "Teachers"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setWho(k); setSel(new Set()); }} className={`px-3 py-2 ${who === k ? "bg-brand/10 text-brand" : "text-stone hover:text-char"}`}>{l}</button>
          ))}
        </div>
        <div className="flex border border-line text-sm">
          {(["pending", "approved", "rejected"] as Tab[]).map((t) => (
            <button key={t} onClick={() => { setTab(t); setSel(new Set()); }}
              className={`px-3 py-2 capitalize ${tab === t ? "bg-brand/10 text-brand" : "text-stone hover:text-char"}`}>
              {t} {data?.counts?.[t] ? <span className="tabular-nums">({data.counts[t]})</span> : null}
            </button>
          ))}
        </div>
        </div>
        {manage && tab === "pending" && (
          <div className="flex items-center gap-2">
            <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="w-52 py-1.5">
              <option value="">Approve (students without a group)</option>
              {groups.data?.groups.map((g) => <option key={g._id} value={g._id}>Approve into “{g.name}”</option>)}
            </Select>
            <Button disabled={!sel.size} onClick={() => decide([...sel], "approve")}><Check className="size-4" /> Approve {sel.size || ""}</Button>
            <Button variant="danger" disabled={!sel.size} onClick={() => decide([...sel], "reject")}><X className="size-4" /></Button>
          </div>
        )}
      </div>

      {msg && <p className="text-sm mb-3">{msg}</p>}
      <ErrorNote>{error}</ErrorNote>
      <Card>
        {loading ? <Spinner /> : !rows.length ? (
          <Empty><UserCheck className="size-6 mx-auto mb-2 text-stone" />No {tab} requests.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                {manage && tab === "pending" && <th className="pl-5 py-3 w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r._id)))} className="accent-[var(--color-brand)]" /></th>}
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Message</th>
                <th className="px-5 py-3 font-medium w-36">{tab === "pending" ? "Requested" : "Decided"}</th>
                {manage && tab === "pending" && <th className="px-5 py-3 w-36" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r._id} className="hover:bg-paper/50">
                  {manage && tab === "pending" && <td className="pl-5 py-3"><input type="checkbox" checked={sel.has(r._id)} className="accent-[var(--color-brand)]"
                    onChange={() => setSel((p) => { const n = new Set(p); if (n.has(r._id)) n.delete(r._id); else n.add(r._id); return n; })} /></td>}
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2"><p className="font-medium">{r.name || r.email.split("@")[0]}</p><Badge tone={r.role === "teacher" ? "brand" : "neutral"}>{r.role === "teacher" ? "Teacher" : "Student"}</Badge></div>
                    <p className="text-xs text-stone">{r.email}</p>
                  </td>
                  <td className="px-5 py-3 text-stone">{r.message || "—"}</td>
                  <td className="px-5 py-3 text-xs text-stone">{new Date(r.decidedAt || r.createdAt).toLocaleDateString()}</td>
                  {manage && tab === "pending" && (
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button onClick={() => decide([r._id], "approve")} className="text-xs text-brand hover:underline mr-3">Approve</button>
                      <button onClick={() => decide([r._id], "reject")} className="text-xs text-stone hover:text-red-700">Reject</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
