"use client";

// Add students by paste or CSV/Excel import, with live verification that each
// email isn't already registered as a teacher / institution account.

import { useEffect, useRef, useState } from "react";
import { Upload, Download, X, CheckCircle2, UserPlus, ShieldAlert, CircleDashed, Loader2, School, Users, Search, Archive, UsersRound, ChevronDown } from "lucide-react";
import api from "@/lib/axios/api";
import { parseStudentSheet, downloadTemplate } from "@/src/groups/services";
import { parseMembers, input, classroomApi, type Member } from "./classrooms";

export type VerifyStatus = "checking" | "not_registered" | "student" | "no_role" | "teacher" | "institution_admin" | "self";
export type PickedStudent = Member & { status: VerifyStatus; accountName?: string; /** added via a group — locked in this list */ fromGroup?: { _id: string; name: string } };

const BADGE: Record<VerifyStatus, { label: string; groupLabel?: string; cls: string; icon: typeof CheckCircle2; blocked?: boolean }> = {
  checking: { label: "Checking…", cls: "bg-line text-stone", icon: Loader2 },
  student: { label: "Has account · will be invited", groupLabel: "Has account", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]", icon: CheckCircle2 },
  no_role: { label: "Has account · will be invited", groupLabel: "Has account", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]", icon: CheckCircle2 },
  not_registered: { label: "No account yet · will be invited", groupLabel: "No account yet", cls: "bg-[#d9a441]/15 text-[#8a6417]", icon: CircleDashed },
  teacher: { label: "Registered as teacher", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
  institution_admin: { label: "Registered as institution", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
  self: { label: "That's you", cls: "bg-rust/12 text-rust", icon: ShieldAlert, blocked: true },
};
export const isBlocked = (s: PickedStudent) => !!BADGE[s.status].blocked;

type KnownClass = { _id: string; name: string; memberCount: number; archived?: boolean; members?: Member[] };

/** Quick add from classrooms / previously taught students. */
function QuickAdd({ taken, onAdd }: { taken: Set<string>; onAdd: (m: Member[], source: string) => void }) {
  const [tab, setTab] = useState<"classes" | "students">("classes");
  const [classes, setClasses] = useState<KnownClass[] | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    Promise.all([api.get("/api/groups"), api.get("/api/groups", { params: { archived: "true" } })])
      .then(async ([a, b]) => {
        const list: KnownClass[] = [...a.data.groups, ...b.data.groups.map((g: KnownClass) => ({ ...g, archived: true }))];
        const full = await Promise.all(list.map((g) => api.get(`/api/groups/${g._id}`).then((r) => ({ ...g, members: r.data.group.members as Member[] })).catch(() => g)));
        setClasses(full);
      })
      .catch(() => setClasses([]));
  }, []);

  const everyone = (() => {
    const by: Record<string, Member & { classes: string[] }> = {};
    (classes || []).forEach((c) => (c.members || []).forEach((m) => {
      const x = (by[m.email] ||= { name: m.name, email: m.email, classes: [] });
      if (!x.name && m.name) x.name = m.name;
      x.classes.push(c.name);
    }));
    return Object.values(by).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  })();
  const shown = everyone.filter((m) => !taken.has(m.email) && `${m.name} ${m.email} ${m.classes.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));

  if (classes === null) return <div className="rounded-xl border border-line p-4 text-xs text-stone flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Loading your classrooms…</div>;
  if (!classes.length) return null;

  return (
    <div className="rounded-xl border border-line overflow-hidden">
      <div className="flex items-center gap-1 px-2 pt-2 border-b border-line bg-paper/60">
        <span className="text-xs font-medium text-stone px-2 mr-1">Quick add</span>
        {([["classes", "From a classroom", School], ["students", "Pick students", Users]] as const).map(([k, l, I]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`text-xs px-3 py-2 -mb-px border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${tab === k ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
            <I size={13} />{l}
          </button>
        ))}
      </div>

      {tab === "classes" ? (
        <ul className="max-h-56 overflow-y-auto divide-y divide-line">
          {classes.map((c) => {
            const fresh = (c.members || []).filter((m) => !taken.has(m.email));
            return (
              <li key={c._id} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${c.archived ? "bg-line text-stone" : "bg-[#2f6f6a]/10 text-[#2f6f6a]"}`}>{c.archived ? <Archive size={14} /> : <School size={14} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}{c.archived && <span className="ml-1.5 text-[10px] font-label text-stone">archived</span>}</span>
                  <span className="block text-[11px] text-stone truncate">{(c.members || []).slice(0, 4).map((m) => m.name || m.email).join(", ")}{(c.members?.length || 0) > 4 ? ` +${(c.members?.length || 0) - 4}` : ""}</span>
                </span>
                <button type="button" disabled={!fresh.length} onClick={() => onAdd(fresh, c.name)}
                  className="font-label text-xs rounded-lg border border-line bg-paper-2 px-3 py-1.5 hover:border-rust hover:text-rust disabled:opacity-40 cursor-pointer disabled:cursor-default whitespace-nowrap">
                  {fresh.length ? `Add ${fresh.length}` : "All added"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div>
          <div className="px-3 py-2 flex items-center gap-2 border-b border-line">
            <label className="flex-1 flex items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5 focus-within:border-rust">
              <Search size={13} className="text-stone" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${everyone.length} students…`} className="bg-transparent outline-none text-xs w-full" />
            </label>
            <button type="button" onClick={() => setPicked(picked.size === shown.length ? new Set() : new Set(shown.map((m) => m.email)))} className="text-xs text-stone hover:text-char cursor-pointer whitespace-nowrap">
              {picked.size && picked.size === shown.length ? "Clear" : "Select all"}
            </button>
            <button type="button" disabled={!picked.size}
              onClick={() => { onAdd(everyone.filter((m) => picked.has(m.email)).map(({ name, email }) => ({ name, email })), "your students"); setPicked(new Set()); }}
              className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap">Add {picked.size || ""}</button>
          </div>
          <ul className="max-h-56 overflow-y-auto divide-y divide-line">
            {shown.map((m) => (
              <li key={m.email}>
                <label className="px-4 py-2 flex items-center gap-3 text-sm cursor-pointer hover:bg-paper/60">
                  <input type="checkbox" checked={picked.has(m.email)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(m.email)) n.delete(m.email); else n.add(m.email); return n; })} className="accent-[#c4622d]" />
                  <span className="w-7 h-7 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-[11px] shrink-0">{(m.name || m.email)[0]?.toUpperCase()}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate">{m.name || m.email}</span><span className="block text-[11px] text-stone truncate">{m.email}</span></span>
                  <span className="text-[10.5px] text-stone truncate max-w-[40%]">{m.classes.join(", ")}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="px-4 py-4 text-xs text-stone">{everyone.length ? "Everyone matching is already added." : "No students in your classrooms yet."}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** "Add from group" — drop-down of the teacher's saved groups; picking one adds its members. */
function GroupMenu({ onAdd }: { onAdd: (members: Member[], source: string, group?: { _id: string; name: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<{ _id: string; name: string; memberCount: number }[] | null>(null);
  const [loading, setLoading] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (!groups) classroomApi.groups().then(setGroups).catch(() => setGroups([]));
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, groups]);
  const pick = async (g: { _id: string; name: string }) => {
    setLoading(g._id);
    try { const full = await classroomApi.get(g._id); onAdd(full.members.map(({ name, email }) => ({ name, email })), `group “${g.name}”`, { _id: g._id, name: g.name }); setOpen(false); }
    finally { setLoading(""); }
  };
  return (
    <div ref={box} className="relative flex-1">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full h-full font-label text-sm rounded-lg bg-char text-paper px-3 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90">
        <UsersRound size={15} /> Add from batch <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-50 right-0 left-0 mt-1.5 card popover-solid p-1.5 max-h-64 overflow-y-auto shadow-lg animate-[popIn_.12s_ease]">
          {!groups ? <div className="p-3 flex justify-center"><Loader2 size={16} className="animate-spin text-stone" /></div>
            : !groups.length ? <p className="p-3 text-xs text-stone">No batches yet. <a href="/teacher/students/groups" className="text-rust">Create one →</a></p>
            : groups.map((g) => (
              <button key={g._id} type="button" onClick={() => pick(g)} disabled={!!loading}
                className="w-full text-left rounded-md px-3 py-2 text-sm flex items-center gap-2 hover:bg-paper cursor-pointer disabled:opacity-50">
                <UsersRound size={13} className="text-[#6b5ca5] shrink-0" />
                <span className="flex-1 truncate">{g.name}</span>
                {loading === g._id ? <Loader2 size={12} className="animate-spin" /> : <span className="font-label text-[11px] text-stone">{g.memberCount}</span>}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

export default function StudentPicker({ value, onChange, existing = [], onImport, groupOnly = false, kind = "classroom", hideList = false, hideQuickAdd = false }: {
  value: PickedStudent[];
  /** classrooms: students come only from groups — no paste, import or single picks */
  groupOnly?: boolean;
  /** "group" hides "will be invited" since groups don't send class invites */
  kind?: "classroom" | "group";
  /** hide the picked-students table when rendered separately by the parent page */
  hideList?: boolean;
  /** hide the Quick add (From a classroom / Pick students) box */
  hideQuickAdd?: boolean;
  /** called with the file name after a CSV / Excel import */
  onImport?: (fileName: string) => void;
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

  const add = (members: Member[], source: string, group?: { _id: string; name: string }) => {
    const seen = new Set([...existing, ...value.map((v) => v.email)]);
    const fresh = members.filter((m) => !seen.has(m.email) && (seen.add(m.email), true));
    const dup = members.length - fresh.length;
    onChange([...value, ...fresh.map((m) => ({ ...m, status: "checking" as const, ...(group ? { fromGroup: group } : {}) }))]);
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
      onImport?.(f.name);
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
      {groupOnly ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-64"><GroupMenu onAdd={add} /></div>
          <span className="text-xs text-stone">Students join a classroom through batches. <a href="/teacher/students/groups" className="text-rust hover:underline">Manage batches →</a></span>
        </div>
      ) : (
      <div className="grid md:grid-cols-[minmax(0,1fr)_220px] gap-3">
        <div className="space-y-2">
          <div className="flex gap-2">
            <input type="email" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === ",") && text.trim()) { e.preventDefault(); addPasted(); } }}
              onPaste={(e) => {
                const t = e.clipboardData.getData("text");
                if (/[\s,;]/.test(t.trim())) { e.preventDefault(); setText(t); setTimeout(() => document.getElementById("sp-add")?.click(), 0); }
              }}
              placeholder="student@college.edu" className={`${input} font-label flex-1`} />
            <button id="sp-add" type="button" onClick={addPasted} disabled={!text.trim()}
              className="font-label text-sm border border-char bg-char text-paper-2 px-4 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40">
              <UserPlus size={14} /> Add email
            </button>
          </div>
          <p className="text-[11px] text-stone">Press Enter to add each one. Pasting a list (one per line or comma-separated) adds them all.</p>
        </div>
        <div className="flex md:flex-col gap-2">
          <GroupMenu onAdd={add} />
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
      )}
      {note && <p className="text-xs text-stone">{note}</p>}

      {!groupOnly && !hideQuickAdd && <QuickAdd taken={new Set([...existing, ...value.map((v) => v.email)])} onAdd={add} />}

      {!hideList && value.length > 0 && (
        <div className="rounded-xl border border-line overflow-hidden">
          <div className="px-4 py-2.5 bg-paper/70 border-b border-line flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="font-medium">{value.length} students</span>
            {kind !== "group" && (
              <>
                <span className="text-[#2f6f6a]">{counts.registered} with account</span>
                <span className="text-[#8a6417]">{counts.invite} to invite</span>
              </>
            )}
            {blocked.length > 0 && <span className="text-rust">{blocked.length} can&apos;t be added</span>}
            <span className="ml-auto flex gap-3">
              {blocked.length > 0 && <button type="button" onClick={() => onChange(value.filter((v) => !isBlocked(v)))} className="text-rust hover:underline cursor-pointer">Remove blocked</button>}
              <button type="button" onClick={() => { onChange([]); setNote(""); setText(""); }} className="text-stone hover:text-char cursor-pointer">Clear all</button>
            </span>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-paper-2 z-10">
                <tr className="font-label text-[10.5px] text-stone uppercase tracking-[0.12em] border-b border-line text-left">
                  <th className="pl-4 pr-2 py-2 font-medium w-8">#</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="pr-3 py-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {value.map((v, idx) => {
                  const b = BADGE[v.status];
                  const I = b.icon;
                  return (
                    <tr key={v.email} className={b.blocked ? "bg-rust/[0.04]" : "hover:bg-paper/40"}>
                      <td className="pl-4 pr-2 py-2 text-xs text-stone tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium text-char whitespace-nowrap">
                        {v.name || <span className="text-stone font-normal">{v.email.split("@")[0]}</span>}
                      </td>
                      <td className="px-3 py-2 text-xs text-stone">{v.email}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[11px] font-label rounded-full px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap ${b.cls}`}>
                            <I size={11} className={v.status === "checking" ? "animate-spin" : ""} />{kind === "group" && b.groupLabel ? b.groupLabel : b.label}
                          </span>
                          {v.fromGroup && !b.blocked && (
                            <span title={`Comes from group “${v.fromGroup.name}”. Edit the group to change its members.`}
                              className="text-[10.5px] font-label rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap max-w-[9rem]">
                              <UsersRound size={10} className="shrink-0" /><span className="truncate">{v.fromGroup.name}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="pr-3 py-2 text-right">
                        {(!v.fromGroup || b.blocked) && (
                          <button type="button" onClick={() => onChange(value.filter((x) => x.email !== v.email))} aria-label={`Remove ${v.email}`} className="w-7 h-7 rounded-md inline-flex items-center justify-center text-stone hover:bg-paper hover:text-rust cursor-pointer">
                            <X size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
