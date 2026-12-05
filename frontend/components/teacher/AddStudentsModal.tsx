"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X, UsersRound, UserPlus } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import { classroomApi, type ClassroomSummary, btn, input, errMsg, notifyClassroomsChanged } from "./classrooms";
import StudentPicker, { isBlocked, type PickedStudent } from "./StudentPicker";

/**
 * Add students = add them to a group. Every student lives in at least one group
 * ("My students" is created automatically), so they can be reused in classrooms.
 */
export default function AddStudentsModal({ open, onClose, onDone, groupId: fixedGroup }: {
  open: boolean; onClose: () => void; onDone?: (msg: string) => void; groupId?: string;
}) {
  const [groups, setGroups] = useState<ClassroomSummary[] | null>(null);
  const [students, setStudents] = useState<PickedStudent[]>([]);
  const [target, setTarget] = useState<string>(fixedGroup || "__new"); // "" = default group, "__new" = new group
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStudents([]); setError(""); setNewName(""); setTarget(fixedGroup || "__new");
    classroomApi.groups().then(setGroups).catch(() => setGroups([]));
  }, [open, fixedGroup]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;

  const ok = students.filter((s) => !isBlocked(s));
  const blocked = students.length - ok.length;

  const save = async () => {
    setBusy(true); setError("");
    const members = ok.map(({ name, email }) => ({ name, email }));
    try {
      let id = target === "__new" ? "" : target;
      let name = "";
      if (!id) {
        name = newName.trim();
        id = (await classroomApi.createGroup({ name, description: "", members }))._id;
      } else {
        const g = await classroomApi.get(id);
        name = g.name;
        const have = new Set(g.members.map((m) => m.email));
        await classroomApi.update(id, { members: [...g.members.map(({ name, email }) => ({ name, email })), ...members.filter((m) => !have.has(m.email))] });
      }
      notifyClassroomsChanged();
      onDone?.(`${members.length} student${members.length === 1 ? "" : "s"} added to ${name}.`);
      onClose();
    } catch (e) { setError(errMsg(e, "Couldn't add students")); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[6vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden animate-[popIn_.18s_ease]">
        <header className="px-6 py-4 border-b border-line flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center"><UserPlus size={17} /></span>
          <div className="flex-1">
            <h2 className="font-semibold">Add students</h2>
            <p className="text-xs text-stone">Students are saved into a batch. Link the batch into classrooms whenever you like.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-paper cursor-pointer" aria-label="Close"><X size={16} /></button>
        </header>

        <div className="p-6 space-y-5 overflow-y-auto">
          {!fixedGroup && (
            <div>
              <span className="block text-xs font-medium text-stone mb-1.5">Add to batch</span>
              <div className="flex flex-wrap gap-2">
                <select value={target} onChange={(e) => setTarget(e.target.value)} className="flex-1 min-w-[220px] rounded-lg border border-line bg-paper-2 px-3 py-2.5 text-sm outline-none focus:border-rust cursor-pointer">
                  <option value="__new">+ New batch…</option>
                  {groups && groups.length > 0 && (
                    <optgroup label={`Your groups (${groups.length})`}>
                      {groups.map((g) => <option key={g._id} value={g._id}>{g.name} · {g.memberCount} students</option>)}
                    </optgroup>
                  )}
                </select>
                {target === "__new" && <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="e.g. Lab batch A" className={`${input} flex-1 min-w-[220px]`} />}
              </div>
            </div>
          )}
          <StudentPicker value={students} onChange={setStudents}
            onImport={(f) => { if (!fixedGroup && target === "__new" && !newName) { setNewName(f.replace(/\.(csv|xlsx?|tsv)$/i, "").replace(/[-_]+/g, " ")); } }} />
          {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
        </div>

        <footer className="px-6 py-4 border-t border-line bg-paper/60 flex items-center gap-2">
          <Link href="/teacher/students/groups" onClick={onClose} className="text-xs text-stone hover:text-rust inline-flex items-center gap-1 mr-auto"><UsersRound size={12} /> Manage batches</Link>
          <button onClick={onClose} className={btn.ghost}>Cancel</button>
          <button onClick={save} disabled={!ok.length || busy || students.some((s) => s.status === "checking") || (target === "__new" && !newName.trim())} className={btn.primary}>
            {busy && <Loader size={16} />} Add {ok.length || ""} student{ok.length === 1 ? "" : "s"}{blocked ? ` (${blocked} blocked skipped)` : ""}
          </button>
        </footer>
      </div>
    </div>
  );
}
