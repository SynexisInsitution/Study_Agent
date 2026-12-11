"use client";

import { useEffect, useState } from "react";
import { Check, X, KeyRound, Loader2 } from "lucide-react";
import api from "@/lib/axios/api";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import Dropdown from "@/components/ui/Dropdown";

type Req = { _id: string; name: string; email: string; message: string; createdAt: string; classId?: string; className?: string };
type Target = { _id: string; name: string; kind: "classroom" | "group" };

const errMsg = (e: unknown) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Something went wrong";

/** Students who asked to join one of this teacher's classes with its class code. */
export default function CodeRequests() {
  const policy = useTeacherPolicy();
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [target, setTarget] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/api/teacher/join-requests").then((r) => setReqs(r.data.requests)).catch(() => setReqs([]));
  useEffect(() => {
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
  useEffect(() => { if (target && !allowed.some((t) => t._id === target)) setTarget(""); }, [allowed, target]);

  const decide = async (ids: string[], decision: "approve" | "reject") => {
    setBusy(true); setMsg("");
    try {
      const { data } = await api.post("/api/teacher/join-requests/decide", { ids, decision, targetId: target });
      setMsg(`${decision === "approve" ? "Approved" : "Declined"} ${data.count} request(s)`);
      setSel(new Set()); load();
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  const mono = "font-label";
  const rows = reqs || [];
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r._id));

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone">Each batch has its own join code. You'll find it at the top of the batch page (My batches). Requests are added to the batch whose code the student used, unless you pick a different one.</p>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-line">
          <h2 className={`${mono} font-semibold flex items-center gap-2`}><KeyRound size={15} className="text-rust" /> Join requests <span className="text-stone font-normal">({rows.length})</span></h2>
          {rows.length > 0 && (
            <div className="flex items-center gap-2">
              <Dropdown
                value={target}
                onChange={setTarget}
                label="Target batch or class"
                className="max-w-[240px]"
                options={[
                  { value: "", label: "Requested batch" },
                  ...allowed.map((t) => ({
                    value: t._id,
                    label: `${t.kind === "group" ? "Batch" : "Class"} · ${t.name}`,
                  })),
                ]}
              />
              <button disabled={!sel.size || busy} onClick={() => decide([...sel], "approve")}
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
          <p className="px-5 py-8 text-sm text-stone text-center">No pending requests. Share a batch code with students to let them ask to join.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className={`${mono} text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left`}>
                <th className="pl-5 py-3 w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r._id)))} className="accent-[var(--color-rust)]" /></th>
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Batch</th>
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
                  <td className="px-5 py-3">{r.className || <span className="text-stone">Not set</span>}</td>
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
