"use client";

import { useMemo, useState } from "react";
import { Send, Trash2, Search, MailPlus } from "lucide-react";
import Link from "next/link";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type DirStudent } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

const ago = (d: string) => {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

// Students added by an admin who haven't signed in to Synexis yet
export default function InvitationsPage() {
  const { can, me } = useAdmin();
  const manage = can("students.manage") && me.role.key !== "faculty_advisor";
  const { data, loading, error, reload } = useGet<{ students: DirStudent[] }>("/api/admin/students");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  const rows = useMemo(() => {
    const s = q.toLowerCase();
    return (data?.students || []).filter((x) => x.status === "invited" && (!s || x.email.includes(s) || x.name.toLowerCase().includes(s)))
      .sort((a, b) => +new Date(a.invitedAt) - +new Date(b.invitedAt));
  }, [data, q]);
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.email));

  const act = async (kind: "resend" | "revoke", emails: string[]) => {
    setMsg(null);
    try {
      if (kind === "resend") {
        const { data } = await api.post("/api/admin/students/resend", { emails });
        setMsg(`Re-sent ${data.resent} invitation(s)`);
      } else {
        if (!confirm(`Revoke ${emails.length} invitation(s)? They'll be removed from the institution and its batches.`)) return;
        await api.post("/api/admin/students/remove", { emails });
      }
      setSel(new Set()); reload();
    } catch (e) { setMsg(errMsg(e)); }
  };

  return (
    <>
      <PageHeader title="Invitations" sub="Students you've added who haven't signed in to Synexis yet. They become active on first sign-in with this email." />
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search invitations" className="pl-9" />
        </div>
        {manage && sel.size > 0 && (
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-stone">{sel.size} selected</span>
            <Button variant="ghost" onClick={() => act("resend", [...sel])}><Send className="size-4" /> Re-send</Button>
            <Button variant="danger" onClick={() => act("revoke", [...sel])}><Trash2 className="size-4" /> Revoke</Button>
          </div>
        )}
      </div>
      {msg && <p className="text-sm mb-3">{msg}</p>}
      <Card>
        {loading ? <Spinner /> : !rows.length ? (
          <Empty><MailPlus className="size-6 mx-auto mb-2 text-stone" />No pending invitations. <Link href="/students" className="text-brand underline">Add students</Link> to invite them.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                {manage && <th className="pl-5 py-3 w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.email)))} className="accent-[var(--color-brand)]" /></th>}
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Batches</th>
                <th className="px-5 py-3 font-medium w-36">Invited</th>
                {manage && <th className="px-5 py-3 w-40" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((s) => (
                <tr key={s.email} className="hover:bg-paper/50">
                  {manage && <td className="pl-5 py-3"><input type="checkbox" checked={sel.has(s.email)} className="accent-[var(--color-brand)]"
                    onChange={() => setSel((p) => { const n = new Set(p); if (n.has(s.email)) n.delete(s.email); else n.add(s.email); return n; })} /></td>}
                  <td className="px-5 py-3"><p className="font-medium">{s.name || s.email.split("@")[0]}</p><p className="text-xs text-stone">{s.email}</p></td>
                  <td className="px-5 py-3"><div className="flex flex-wrap gap-1">{s.groups.length ? s.groups.map((g) => <Badge key={g._id}>{g.name}</Badge>) : <span className="text-xs text-stone">—</span>}</div></td>
                  <td className="px-5 py-3 text-xs text-stone">{ago(s.invitedAt)}</td>
                  {manage && (
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button onClick={() => act("resend", [s.email])} className="text-xs text-brand hover:underline mr-3">Re-send</button>
                      <button onClick={() => act("revoke", [s.email])} className="text-xs text-stone hover:text-red-700">Revoke</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-stone mt-3">Invitation emails will be sent once SES is connected; re-send updates the invite date for now.</p>
    </>
  );
}
