"use client";

// Add students by paste or CSV/Excel import, with live verification that each
// email isn't already registered as a teacher / institution account.

import { useEffect, useRef, useState } from "react";
import { Upload, Download, X, CheckCircle2, UserPlus, ShieldAlert, CircleDashed, Loader2 } from "lucide-react";
import api from "@/lib/axios/api";
import { parseStudentSheet, downloadTemplate } from "@/src/groups/services";
import { parseMembers, input, type Member } from "./classrooms";

export type VerifyStatus = "checking" | "not_registered" | "student" | "no_role" | "teacher" | "institution_admin" | "self";
export type PickedStudent = Member & { status: VerifyStatus; accountName?: string };

const BADGE: Record<VerifyStatus, { label: string; cls: string; icon: typeof CheckCircle2; blocked?: boolean }> = {
  checking: { label: "Checking…", cls: "bg-line text-stone", icon: Loader2 },
  student: { label: "Registered student", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]", icon: CheckCircle2 },
  no_role: { label: "Registered, no role yet", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]", icon: CheckCircle2 },
  not_registered: { label: "Not signed up · will be invited", cls: "bg-[#d9a441]/15 text-[#8a6417]", icon: CircleDashed },
  teacher: { label: "Registered as teacher", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
  institution_admin: { label: "Registered as institution", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
  self: { label: "That's you", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
};
export const isBlocked = (s: PickedStudent) => !!BADGE[s.status].blocked;

export default function StudentPicker({ value, onChange, existing = [] }: {
  value: PickedStudent[];
  onChange: (v: PickedStudent[]) => void;
  /** emails already in the class (skipped as duplicates) */
  existing?: string[];
}) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);

  // Verify any rows still "checking"
  useEffect(() => {
    const pending = value.filter((v) => v.status === "checking").map((v) => v.email);
    if (!pending.length) return;
    const t = setTimeout(async () => {
      try {
        const { data } = await api.post("/api/teacher/students/verify", { emails: pending });
        const by: Record<string, { status: VerifyStatus; name?: string }> = Object.fromEntries(data.results.map((r: { email: string; status: VerifyStatus; name?: string }) => [r.email, r]));
        onChange(latest.current.map((v) => (by[v.email] ? { ...v, status: by[v.email].status, accountName: by[v.email].name, name: v.name || by[v.email].name || "" } : v)));
      } catch {
        onChange(latest.current.map((v) => (v.status === "checking" ? { ...v, status: "not_registered" } : v)));
      }
    }, 300);
    return () => clearTimeout(t);
  }, [value, onChange]);

  const add = (members: Member[], source: string) => {
    const seen = new Set([...existing, ...value.map((v) => v.email)]);
    const fresh = members.filter((m) => !seen.has(m.email) && (seen.add(m.email), true));
    const dup = members.length - fresh.length;
    onChange([...value, ...fresh.map((m) => ({ ...m, status: "checking" as const }))]);
    setNote(`${fresh.length} added from ${source}${dup ? ` · ${dup} duplicate${dup > 1 ? "s" : ""} skipped` : ""}`);
  };

  const addPasted = () => {
    const { members, invalid } = parseMembers(text);
    if (members.length) add(members, "paste");
    setText(invalid.join("\n"));
    if (invalid.length) setNote(`${invalid.length} line${invalid.length > 1 ? "s" : ""} not recognised as emails — left in the box`);
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    setImporting(true);
    try {
      const r = await parseStudentSheet(f);
      add(r.members, f.name);
      if (r.skippedNoEmail) setNote((n) => `${n} · ${r.skippedNoEmail} rows without email skipped`);
    } catch {
      setNote("Couldn't read that file. Use .csv or .xlsx with Name and Email columns.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const blocked = value.filter(isBlocked);
  const counts = {
    registered: value.filter((v) => v.status === "student" || v.status === "no_role").length,
    invite: value.filter((v) => v.status === "not_registered").length,
  };

  return (
    <div className="space-y-3">
      <div className="grid md:grid-cols-[minmax(0,1fr)_220px] gap-3">
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) addPasted(); }}
          placeholder={"Paste emails, one per line or comma-separated\nasha@college.edu\nRahul Verma <rahul@college.edu>"}
          className={`${input} font-label resize-none`} />
        <div className="flex md:flex-col gap-2">
          <button type="button" onClick={addPasted} disabled={!text.trim()}
            className="flex-1 font-label text-sm rounded-lg bg-char text-paper px-3 py-2.5 inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer">
            <UserPlus size={15} /> Add pasted
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={importing}
            className="flex-1 font-label text-sm rounded-lg border border-line bg-paper-2 px-3 py-2.5 inline-flex items-center justify-center gap-2 hover:border-rust hover:text-rust cursor-pointer disabled:opacity-50">
            {importing ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Import CSV / Excel
          </button>
          <button type="button" onClick={downloadTemplate} className="text-xs text-stone hover:text-rust inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Download size={13} /> Template
          </button>
          <input ref={fileRef} type="file" accept=".csv,.xlsx" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
      </div>
      {note && <p className="text-xs text-stone">{note}</p>}

      {value.length > 0 && (
        <div className="rounded-xl border border-line overflow-hidden">
          <div className="px-4 py-2.5 bg-paper/70 border-b border-line flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="font-medium">{value.length} students</span>
            <span className="text-[#2f6f6a]">{counts.registered} registered</span>
            <span className="text-[#8a6417]">{counts.invite} to invite</span>
            {blocked.length > 0 && <span className="text-rust">{blocked.length} can&apos;t be added</span>}
            <span className="ml-auto flex gap-3">
              {blocked.length > 0 && <button type="button" onClick={() => onChange(value.filter((v) => !isBlocked(v)))} className="text-rust hover:underline cursor-pointer">Remove blocked</button>}
              <button type="button" onClick={() => onChange([])} className="text-stone hover:text-char cursor-pointer">Clear all</button>
            </span>
          </div>
          <ul className="max-h-72 overflow-y-auto divide-y divide-line">
            {value.map((v) => {
              const b = BADGE[v.status];
              const I = b.icon;
              return (
                <li key={v.email} className={`px-4 py-2 flex items-center gap-3 text-sm ${b.blocked ? "bg-rust/[0.04]" : ""}`}>
                  <span className="w-7 h-7 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-[11px] shrink-0">{(v.name || v.email)[0]?.toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{v.name || <span className="text-stone">No name</span>}</span>
                    <span className="block text-[11px] text-stone truncate">{v.email}</span>
                  </span>
                  <span className={`text-[11px] font-label rounded-full px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap ${b.cls}`}>
                    <I size={11} className={v.status === "checking" ? "animate-spin" : ""} />{b.label}
                  </span>
                  <button type="button" onClick={() => onChange(value.filter((x) => x.email !== v.email))} aria-label={`Remove ${v.email}`} className="w-7 h-7 rounded-md flex items-center justify-center text-stone hover:bg-paper hover:text-rust cursor-pointer">
                    <X size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
          {blocked.length > 0 && (
            <p className="px-4 py-2.5 border-t border-line text-xs text-rust bg-rust/[0.04]">
              Teacher and institution accounts can&apos;t join a class as students. Remove them to continue.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
