"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, ShieldCheck, Check, X, User, ArrowRight } from "lucide-react";
import api from "@/lib/axios/api";
import { PageHeader, btn } from "@/components/teacher/classrooms";
import JoinWithCode from "@/components/JoinWithCode";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import { getWorkspace, switchWorkspace } from "@/lib/workspace";

type WS = { id: string; name: string; kind: "personal" | "institution"; role: string; classes?: number; advises?: number };

const LABEL: Record<string, string> = {
  "classrooms.create": "Create classrooms", "classrooms.delete": "Delete classrooms", "groups.manage": "Manage your batches",
  "classrooms.direct": "Add students directly to classrooms", "students.external": "Add students outside the institution list",
};

export default function WorkspacesPage() {
  const p = useTeacherPolicy();
  const [list, setList] = useState<WS[] | null>(null);
  const current = getWorkspace();
  useEffect(() => { api.get("/api/me/workspaces").then((r) => setList(r.data.workspaces)).catch(() => setList([])); }, []);

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Settings", href: "/teacher/settings" }, { label: "Workspaces" }]}
        title="Workspaces" sub="Teach on your own and at any number of institutions. Each workspace keeps its own classes, students, docs, rules and branding." />

      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="card overflow-hidden">
          <h2 className="font-label font-semibold px-6 py-4 border-b border-line">Your workspaces</h2>
          <ul className="divide-y divide-line">
            {(list || []).map((w) => {
              const on = w.id === current || (!list?.some((x) => x.id === current) && w.id === "personal");
              return (
                <li key={w.id} className="flex items-center gap-4 px-6 py-4">
                  <span className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${w.kind === "personal" ? "bg-paper border border-line text-stone" : "bg-rust/10 text-rust"}`}>
                    {w.kind === "personal" ? <User size={18} /> : <Building2 size={18} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-label font-semibold truncate">{w.name}</p>
                    <p className="text-sm text-stone">{w.kind === "personal" ? "Your own classes — full control" : `${w.role} · ${w.classes || 0} assigned class${w.classes === 1 ? "" : "es"}${w.advises ? ` · advisor of ${w.advises}` : ""}`}</p>
                  </div>
                  {on ? <span className="font-label text-xs text-rust inline-flex items-center gap-1 shrink-0"><Check size={13} /> Current</span>
                    : <button onClick={() => switchWorkspace(w.id, "/teacher/settings/institution")} className={btn.ghost}>Switch <ArrowRight size={14} /></button>}
                </li>
              );
            })}
            {list === null && <li className="px-6 py-6 text-sm text-stone">Loading…</li>}
          </ul>
        </div>

        {!p.loading && !p.independent && p.institution && (
          <div className="card p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-rust" />
              <p className="font-label font-semibold">Your role at {p.institution.name}: {p.role?.name || "Teacher"}</p>
            </div>
            <ul className="grid sm:grid-cols-2 gap-2.5 mt-4">
              {Object.entries(LABEL).map(([k, l]) => {
                const ok = p.can(k as never);
                return <li key={k} className={`flex items-center gap-2 text-sm ${ok ? "" : "text-stone"}`}>{ok ? <Check size={15} className="text-[#2f6f6a] shrink-0" /> : <X size={15} className="shrink-0" />}{l}</li>;
              })}
            </ul>
            <div className="flex items-center justify-between mt-5 pt-4 border-t border-line">
              <p className="text-xs text-stone">Set by {p.institution.name}&apos;s admins.</p>
              <Link href="/teacher/batches" className="text-sm text-rust hover:underline">Assigned classes →</Link>
            </div>
          </div>
        )}
      </div>

      <JoinWithCode role="teacher" />
    </div>
  );
}
