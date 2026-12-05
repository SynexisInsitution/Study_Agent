"use client";

import { useEffect, useState } from "react";
import { Copy, RefreshCw, KeyRound } from "lucide-react";
import api from "@/lib/axios/api";

/** This class's own join code. Students enter it to ask to join this class. */
export default function ClassJoinCode({ classId }: { classId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.get(`/api/teacher/classrooms/${classId}/join-code`).then((r) => setCode(r.data.joinCode)).catch(() => setCode(null));
  }, [classId]);

  const copy = async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const regenerate = async () => {
    if (!confirm("Generate a new code for this class? The old one stops working.")) return;
    const { data } = await api.post(`/api/teacher/classrooms/${classId}/join-code/regenerate`);
    setCode(data.joinCode);
  };

  return (
    <div className="mt-4 card px-4 py-3 flex flex-wrap items-center gap-3">
      <KeyRound size={16} className="text-rust" />
      <span className="font-label text-[11px] uppercase tracking-[0.18em] text-stone">Class code</span>
      <span className="font-label text-lg font-bold tracking-[0.25em]">{code || "······"}</span>
      <span className="text-xs text-stone flex-1 min-w-[180px]">Students enter this code to ask to join this class. Approve them under Students → Requests.</span>
      <button onClick={copy} className="font-label inline-flex items-center gap-1.5 card px-3 py-1.5 text-xs hover:border-rust hover:text-rust cursor-pointer"><Copy size={13} /> {copied ? "Copied" : "Copy"}</button>
      <button onClick={regenerate} className="font-label inline-flex items-center gap-1.5 card px-3 py-1.5 text-xs hover:border-rust hover:text-rust cursor-pointer"><RefreshCw size={13} /> New code</button>
    </div>
  );
}
