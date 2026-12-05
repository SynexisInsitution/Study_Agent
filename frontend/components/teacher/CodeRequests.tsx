"use client";

import { useEffect, useState } from "react";
import { Copy, RefreshCw, Check, X, KeyRound, Loader2 } from "lucide-react";
import api from "@/lib/axios/api";
import { useTeacherPolicy } from "@/lib/teacherPolicy";

type Req = { _id: string; name: string; email: string; message: string; createdAt: string };
type Target = { _id: string; name: string; kind: "classroom" | "group" };

const errMsg = (e: unknown) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Something went wrong";

/** The teacher's personal join code + students who asked to join with it. */
export default function CodeRequests() {
  const policy = useTeacherPolicy();
  const [code, setCode] = useState<string | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [target, setTarget] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);

  const load = () => api.get("/api/teacher/join-requests").then((r) => setReqs(r.data.requests)).catch(() => setReqs([]));
  useEffect(() => {
    api.get("/api/teacher/join-code").then((r) => setCode(r.data.joinCode)).catch(() => {});
    load();
    Promise.all([api.get("/api/groups"), api.get("/api/groups", { params: { kind: "group" } })]).then(([c, g]) => {
      const list: Target[] = [
        ...(c.data.groups || []).map((x: { _id: string; name: string }) => ({ _id: x._id, name: x.name, kind: "classroom" as const })),
        ...(g.data.groups || []).map((x: { _id: string; name: string }) => ({ _id: x._id, name: x.name, kind: "group" as const })),
      ];
      setTargets(list);
    }).catch(() => {});
  }, []);

  // Institution teachers without "add directly" must approve into a group
  const allowed = targets.filter((t) => (t.kind === "group" ? policy.can("groups.manage") : policy.can("classrooms.direct")));
  useEffect(() => { if (!allowed.some((t) => t._id === target)) setTarget(allowed[0]?._id || ""); }, [allowed, target]);

  const decide = async (ids: string[], decision: "approve" | "reject") => {
    setBusy(true); setMsg("");
    try {
      const { data } = await api.post("/api/teacher/join-requests/decide", { ids, decision, targetId: target });
      setMsg(`${decision === "approve" ? "Approved" : "Declined"} ${data.count} request(s)`);
      setSel(new Set()); load();
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  const copy = async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const regenerate = async () => {
    if (!confirm("Generate a new code? The old one stops working.")) return;
    const { data } = await api.post("/api/teacher/join-code/regenerate");
    setCode(data.joinCode);
  };

  const mono = "font-label";
  const rows = reqs || [];
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r._id));

  return (
    <div className="space-y-4">
      <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className={`${mono} text-[11px] uppercase tracking-[0.18em] text-stone`}>Your join code</p>
          <p className={`${mono} text-3xl font-bold tracking-[0.25em] mt-1`}>{code || "······"}</p>
          <p className="text-xs text-stone mt-1">Share it with students — they enter it in Synexis to ask to join you. You choose the classroom or batch when you approve.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={copy} className={`${mono} inline-flex items-center gap-2 card px-4 py-2.5 text-sm hover:border-rust hover:text-rust cursor-pointer`}>
            <Copy size={15} /> {copied ? "Copied" : "Copy"}
          </button>
          <button onClick={regenerate} className={`${mono} inline-flex items-center gap-2 card px-4 py-2.5 text-sm hover:border-rust hover:text-rust cursor-pointer`}>
            <RefreshCw size={15} /> New code
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-line">
          <h2 className={`${mono} font-semibold flex items-center gap-2`}><KeyRound size={15} className="text-rust" /> Requests with your code <span className="text-stone font-normal">({rows.length})</span></h2>
          {rows.length > 0 && (
            <div className="flex items-center gap-2">
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="bg-paper border border-line rounded-lg px-3 py-2 text-sm outline-none focus:border-rust max-w-[240px]">
                {!allowed.length && <option value="">Create a {policy.can("classrooms.direct") ? "classroom" : "group"} first</option>}
                {allowed.map((t) => <option key={t._id} value={t._id}>{t.kind === "group" ? "Group" : "Class"} · {t.name}</option>)}
              </select>
              <button disabled={!sel.size || !target || busy} onClick={() => decide([...sel], "approve")}
                className={`${mono} rounded-lg inline-flex items-center gap-2 bg-rust text-paper-2 px-4 py-2 text-sm hover:bg-rust-dark disabled:opacity-40 cursor-pointer`}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve {sel.size || ""}
              </button>
              <button disabled={!sel.size || busy} onClick={() => decide([...sel], "reject")}
                className={`${mono} rounded-lg inline-flex items-center gap-2 border border-rust/50 text-rust px-3 py-2 text-sm hover:bg-rust hover:text-paper-2 disabled:opacity-40 cursor-pointer`}>
                <X size={14} />
              </button>
            </div>
          )}
        </div>
        {msg && <p className="px-5 pt-3 text-sm">{msg}</p>}
        {reqs === null ? <div className="py-10 flex justify-center"><Loader2 className="animate-spin text-stone" /></div> : !rows.length ? (
          <p className="px-5 py-8 text-sm text-stone text-center">No pending requests. Share your code with students to let them ask to join.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className={`${mono} text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left`}>
                <th className="pl-5 py-3 w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r._id)))} className="accent-[var(--color-rust)]" /></th>
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Message</th>
                <th className="px-5 py-3 font-medium w-32">Requested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r._id} className="hover:bg-paper/50">
                  <td className="pl-5 py-3"><input type="checkbox" checked={sel.has(r._id)} className="accent-[var(--color-rust)]"
                    onChange={() => setSel((p) => { const n = new Set(p); if (n.has(r._id)) n.delete(r._id); else n.add(r._id); return n; })} /></td>
                  <td className="px-5 py-3"><p className="font-medium">{r.name || r.email.split("@")[0]}</p><p className="text-xs text-stone">{r.email}</p></td>
                  <td className="px-5 py-3 text-stone">{r.message || "—"}</td>
                  <td className="px-5 py-3 text-xs text-stone">{new Date(r.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
