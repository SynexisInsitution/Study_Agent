"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Plus, Mic, BarChart3, Trash2, Loader2, Play, Pencil, Timer } from "lucide-react";
import { deleteAssignment, fetchAssignments, startAssignment } from "../services";
import type { Assignment } from "../types";
import { AssignVivaModal } from "./AssignVivaModal";

type SectionOption = { _id: string; title: string; pageStart: number; pageEnd: number };

export function AssignmentsPanel({ fileId, sections }: { fileId: string; sections: SectionOption[] }) {
  const router = useRouter();
  const [isOwner, setIsOwner] = useState(false);
  const [items, setItems] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await fetchAssignments(fileId);
      setIsOwner(d.isOwner);
      setItems(d.assignments);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fileId]);

  useEffect(() => {
    if (fileId) load();
  }, [fileId, load]);

  const start = async (a: Assignment) => {
    setError("");
    setStartingId(a._id);
    try {
      const s = await startAssignment(a._id);
      router.push(`/viva/${s.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setStartingId(null);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this assignment? Student attempts stay saved.")) return;
    await deleteAssignment(id).catch(() => {});
    setItems((prev) => prev.filter((a) => a._id !== id));
  };

  return (
    <div>
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-char flex items-center gap-2">
            <ClipboardCheck size={24} className="text-[#2f6f6a]" />
            Assignments
          </h2>
          <p className="text-sm text-stone mt-1">
            {isOwner ? "Voice vivas you assigned on this book" : "Voice vivas assigned to you"}
          </p>
        </div>
        {isOwner && (
          <button onClick={() => { setEditing(null); setShowModal(true); }} className="shrink-0 px-3 py-2 rounded-lg bg-[#2f6f6a] hover:bg-[#2f6f6a] text-white text-sm font-semibold flex items-center gap-1.5">
            <Plus size={16} /> Assign viva
          </button>
        )}
      </div>

      {error && <p className="text-sm text-rust mb-3">{error}</p>}

      {loading ? (
        <div className="h-32 rounded-xl bg-paper-2 border border-line animate-pulse" />
      ) : items.length === 0 ? (
        <div className="text-center py-12 bg-paper-2 rounded-xl border border-line">
          <Mic size={44} className="mx-auto text-stone mb-3" />
          <p className="text-stone">{isOwner ? "No vivas assigned yet" : "Nothing assigned to you yet"}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {items.map((a) => {
            const s = a.stats;
            const done = s.bestScore !== null;
            return (
              <div
                key={a._id}
                onClick={() => isOwner && router.push(`/teacher/vivas/results/${a._id}`)}
                className={`p-4 rounded-xl bg-paper-2 border border-line hover:border-line transition-colors ${isOwner ? "cursor-pointer" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-char truncate">{a.title}</h3>
                    <p className="text-xs text-stone mt-1">
                      {a.sectionTitle || "Whole book"} · {a.count} questions · {a.difficulty} ·{" "}
                      <Timer size={11} className="inline -mt-0.5" /> {a.answerTimeSec < 60 ? `${a.answerTimeSec}s` : `${a.answerTimeSec / 60} min`}/answer
                    </p>
                  </div>
                  {isOwner ? (
                    <span className="text-xs text-char bg-paper rounded-full px-2.5 py-1 shrink-0">
                      {s.studentsAttempted}/{a.studentCount} attempted
                    </span>
                  ) : done ? (
                    <span className="text-xs text-[#2f6f6a] bg-[#2f6f6a]/10 rounded-full px-2.5 py-1 shrink-0">
                      Best {s.bestScore}/{s.maxScore}
                    </span>
                  ) : null}
                </div>

                <div className="flex gap-2 mt-4" onClick={(e) => e.stopPropagation()}>
                  {isOwner ? (
                    <>
                      <button onClick={() => router.push(`/teacher/vivas/results/${a._id}`)} className="flex-1 px-3 py-2 rounded-lg bg-paper hover:bg-line text-char text-sm font-medium flex items-center justify-center gap-2">
                        <BarChart3 size={14} /> Results
                      </button>
                      <button onClick={() => { setEditing(a); setShowModal(true); }} title="Edit settings" className="px-3 py-2 rounded-lg bg-paper hover:bg-line text-char">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => start(a)} title="Test-run this viva yourself" className="px-3 py-2 rounded-lg bg-paper hover:bg-line text-char">
                        {startingId === a._id ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                      </button>
                      <button onClick={() => remove(a._id)} className="px-3 py-2 rounded-lg bg-rust/10 hover:bg-rust/15 text-rust">
                        <Trash2 size={14} />
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => start(a)}
                      disabled={!!startingId}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#2f6f6a] hover:bg-[#2f6f6a] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      {startingId === a._id ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
                      {s.inProgressSessionId ? "Resume viva" : done ? "Retake viva" : "Start viva"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <AssignVivaModal
          key={editing?._id || "new"}
          fileId={fileId}
          sections={sections}
          editing={editing}
          onClose={() => { setShowModal(false); setEditing(null); }}
          onCreated={load}
        />
      )}
    </div>
  );
}
