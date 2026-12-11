"use client";

import React, { useEffect, useState } from "react";
import { X, Loader2, Users } from "lucide-react";
import { createAssignment, fetchGroups, updateAssignment } from "../services";
import type { Assignment, Difficulty, GroupOption } from "../types";
import Dropdown from "@/components/ui/Dropdown";

type SectionOption = { _id: string; title: string; pageStart: number; pageEnd: number };

export function AssignVivaModal({
  fileId, sections, editing, onClose, onCreated,
}: {
  fileId: string;
  sections: SectionOption[];
  editing?: Assignment | null; // set → edit mode
  onClose: () => void;
  onCreated: () => void;
}) {
  const [sectionId, setSectionId] = useState<string>(editing ? editing.sectionId || "" : sections[0]?._id || "");
  const [title, setTitle] = useState(editing?.title || "");
  const [emails, setEmails] = useState((editing?.studentEmails || []).join(", "));
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [count, setCount] = useState(editing?.count || 5);
  const [difficulty, setDifficulty] = useState<Difficulty>(editing?.difficulty || "medium");
  const [answerTimeSec, setAnswerTimeSec] = useState(editing?.answerTimeSec || 90);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchGroups().then(setGroups);
  }, []);

  const toggleGroup = (id: string) =>
    setGroupIds((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));

  const submit = async () => {
    setError("");
    const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
    if (!list.length && !groupIds.length) return setError("Add at least one student email or group");
    setSaving(true);
    try {
      const body = { sectionId: sectionId || null, title, emails: list, groupIds, count, difficulty, answerTimeSec };
      if (editing) await updateAssignment(editing._id, body);
      else await createAssignment({ fileId, ...body });
      onCreated();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const field = "w-full px-3 py-2 rounded-lg bg-paper border border-line text-char text-sm focus:outline-none focus:border-[#2f6f6a]/50";

  return (
    <div className="fixed inset-0 z-50 bg-char/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="modal-panel w-full max-w-lg bg-paper-2 border border-line rounded-2xl p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-char">{editing ? "Edit viva" : "Assign a voice viva"}</h3>
          <button onClick={onClose} className="text-stone hover:text-char"><X size={20} /></button>
        </div>

        <div className="space-y-4">
          <div className="block">
            <span className="text-sm text-char">Section</span>
            <Dropdown
              value={sectionId}
              onChange={setSectionId}
              label="Section"
              className="w-full mt-1"
              options={[
                { value: "", label: "Whole book" },
                ...sections.map((s) => ({
                  value: s._id,
                  label: `${s.title} (pages ${s.pageStart}–${s.pageEnd})`,
                })),
              ]}
            />
          </div>

          <label className="block">
            <span className="text-sm text-char">Title (optional)</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DP viva – week 3" className={`${field} mt-1`} />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="text-sm text-char">Questions</span>
              <input type="number" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${field} mt-1`} />
            </label>
            <div className="block">
              <span className="text-sm text-char">Difficulty</span>
              <Dropdown
                value={difficulty}
                onChange={(v) => setDifficulty(v as Difficulty)}
                label="Difficulty"
                className="w-full mt-1"
                options={[
                  { value: "easy", label: "Easy" },
                  { value: "medium", label: "Medium" },
                  { value: "hard", label: "Hard" },
                ]}
              />
            </div>
            <div className="block">
              <span className="text-sm text-char">Time / answer</span>
              <Dropdown
                value={String(answerTimeSec)}
                onChange={(v) => setAnswerTimeSec(Number(v))}
                label="Time per answer"
                className="w-full mt-1"
                options={[30, 45, 60, 90, 120, 180, 300].map((t) => ({
                  value: String(t),
                  label: t < 60 ? `${t}s` : `${t / 60} min`,
                }))}
              />
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <span className="text-sm text-char">Groups</span>
              <div className="flex flex-wrap gap-2 mt-2">
                {groups.map((g) => {
                  const on = groupIds.includes(g._id);
                  return (
                    <button
                      key={g._id}
                      onClick={() => toggleGroup(g._id)}
                      className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 border transition-colors ${on ? "bg-[#2f6f6a]/10 border-[#2f6f6a]/50 text-[#2f6f6a]" : "bg-paper border-line text-char hover:border-rust/40"}`}
                    >
                      <Users size={12} /> {g.name} · {g.memberCount}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block">
            <span className="text-sm text-char">Student emails</span>
            <textarea value={emails} onChange={(e) => setEmails(e.target.value)} rows={3} placeholder="one@college.edu, two@college.edu" className={`${field} mt-1 resize-none`} />
          </label>

          {editing && <p className="text-xs text-stone">Changes apply to new attempts. Finished attempts keep their original settings.</p>}
          {error && <p className="text-sm text-rust">{error}</p>}

          <button
            onClick={submit}
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[#2f6f6a] hover:bg-[#2f6f6a] disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2"
          >
            {saving && <Loader2 size={16} className="animate-spin" />} {editing ? "Save changes" : "Assign"}
          </button>
        </div>
      </div>
    </div>
  );
}
