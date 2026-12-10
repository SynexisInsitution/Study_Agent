"use client";

import { useEffect, useState } from "react";
import { Building2, GraduationCap, KeyRound, Loader2, Clock, CheckCircle2, XCircle } from "lucide-react";
import api from "@/lib/axios/api";

type Mine = { _id: string; kind: "institution" | "teacher"; role: string; status: "pending" | "approved" | "rejected"; name: string; createdAt: string };
type Result = { status: "pending" | "member"; kind: "institution" | "teacher" | "batch"; name: string; joined?: boolean }; // Suggested by Claude: joined = added just now

const errMsg = (e: unknown) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Something went wrong";

/**
 * One box for institution codes (students + teachers) and teacher codes (students).
 * `role` only changes the wording; the backend decides what the code is.
 */
export default function JoinWithCode({
  role,
  compact,
  variant = "default",
  onDone,
}: {
  role: "student" | "teacher";
  compact?: boolean;
  variant?: "default" | "obsidian";
  onDone?: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [mine, setMine] = useState<Mine[] | null>(null);

  const loadMine = () => api.get("/api/join/mine").then((r) => setMine(r.data.requests)).catch(() => setMine([]));
  useEffect(() => { loadMine(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const { data } = await api.post("/api/join", { code });
      setResult(data); setCode(""); loadMine();
      onDone?.();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  const mono = "font-label";
  const isObsidian = variant === "obsidian";
  const pending = (mine || []).filter((m) => m.status === "pending");
  const recent = (mine || []).filter((m) => m.status !== "pending").slice(0, 3);

  return (
    <div className={compact ? "" : isObsidian ? "rounded-2xl border border-white/[0.08] bg-[#0D0D11] p-5" : "card p-5"}>
      {!compact && (
        <div className="flex items-start gap-3 mb-4">
          <span className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${isObsidian ? "bg-white/[0.06] border border-white/10 text-zinc-100" : "bg-rust/10 text-rust"}`}><KeyRound size={18} /></span>
          <div>
            <h3 className={`${mono} font-semibold ${isObsidian ? "text-zinc-100" : ""}`}>Join with a code</h3>
            <p className={`text-sm mt-0.5 ${isObsidian ? "text-zinc-400" : "text-stone"}`}>
              {role === "student"
                ? "Got a code from your institution or a batch? Enter it to ask to join."
                : "Working with an institution? Enter its code to ask to join as a teacher."}
            </p>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
          maxLength={12}
          placeholder={role === "student" ? "Institution or batch code" : "Institution code"}
          className={`${mono} flex-1 min-w-0 rounded-xl px-4 py-2.5 text-base tracking-[0.25em] uppercase outline-none transition-all placeholder:tracking-normal placeholder:text-sm ${
            isObsidian
              ? "bg-white/[0.03] border border-white/[0.1] text-zinc-100 placeholder:text-zinc-500 focus:border-white/30 focus:ring-2 focus:ring-white/10"
              : "bg-paper border border-line focus:border-rust"
          }`}
        />
        <button disabled={!code.trim() || busy}
          className={`${mono} rounded-xl inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-all disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed active:scale-[0.98] ${
            isObsidian
              ? "bg-white text-black hover:bg-zinc-200 shadow-[0_0_20px_rgba(255,255,255,0.12)]"
              : "bg-rust text-paper-2 hover:bg-rust-dark"
          }`}>
          {busy && <Loader2 size={15} className="animate-spin" />} Request
        </button>
      </form>

      {error && (
        <p role="alert" className={`mt-3 text-sm px-3.5 py-2.5 rounded-xl border ${isObsidian ? "border-red-500/30 bg-red-500/10 text-red-300" : "border-rust/40 text-rust"}`}>
          {error}
        </p>
      )}
      {result && (
        <p className={`mt-3 text-sm px-3.5 py-2.5 rounded-xl border flex items-center gap-2 ${isObsidian ? "border-white/10 bg-white/[0.03] text-zinc-200" : "border-line bg-paper"}`}>
          {result.status === "member" ? <CheckCircle2 size={15} className={isObsidian ? "text-emerald-400" : "text-green-700"} /> : <Clock size={15} className={isObsidian ? "text-zinc-300" : "text-rust"} />}
          {result.status === "member"
            ? (result.joined ? <>You&apos;ve joined <b>{result.name}</b>.</> : <>You&apos;re already part of <b>{result.name}</b>.</>)
            : <>Request sent to <b>{result.name}</b>. {result.kind === "institution" ? "An admin" : "The teacher"} will review it.</>}
        </p>
      )}

      {(pending.length > 0 || recent.length > 0) && (
        <ul className="mt-4 space-y-2">
          {[...pending, ...recent].map((m) => (
            <li key={m._id} className={`flex items-center gap-2.5 text-sm ${isObsidian ? "text-zinc-300" : ""}`}>
              {m.kind === "institution"
                ? <Building2 size={14} className={isObsidian ? "text-zinc-500 shrink-0" : "text-stone shrink-0"} />
                : <GraduationCap size={14} className={isObsidian ? "text-zinc-500 shrink-0" : "text-stone shrink-0"} />}
              <span className="flex-1 truncate">{m.name || (m.kind === "institution" ? "Institution" : "Teacher")}</span>
              <span className={`inline-flex items-center gap-1 text-xs ${
                m.status === "approved"
                  ? (isObsidian ? "text-emerald-400" : "text-green-700")
                  : m.status === "rejected"
                    ? (isObsidian ? "text-zinc-500" : "text-stone")
                    : (isObsidian ? "text-amber-300" : "text-rust")
              }`}>
                {m.status === "approved" ? <CheckCircle2 size={12} /> : m.status === "rejected" ? <XCircle size={12} /> : <Clock size={12} />}
                {m.status === "pending" ? "Waiting for approval" : m.status === "approved" ? "Approved" : "Declined"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
