"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Check, ShieldCheck, User, X } from "lucide-react";
import api from "@/lib/axios/api";
import { PageHeader, btn } from "@/components/teacher/classrooms";
import JoinWithCode from "@/components/JoinWithCode";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import { getWorkspace, switchWorkspace } from "@/lib/workspace";

type WS = {
  id: string;
  name: string;
  kind: "personal" | "institution";
  role: string;
  classes?: number;
  advises?: number;
};

const LABEL: Record<string, string> = {
  "classrooms.create": "Create classrooms",
  "classrooms.delete": "Delete classrooms",
  "groups.manage": "Manage your batches",
  "classrooms.direct": "Add students directly to classrooms",
  "students.external": "Add students outside the institution list",
};

export default function WorkspacesPage() {
  const p = useTeacherPolicy();
  const [list, setList] = useState<WS[] | null>(null);
  const current = getWorkspace();

  useEffect(() => {
    api
      .get("/api/me/workspaces")
      .then((r) => setList(r.data.workspaces))
      .catch(() => setList([]));
  }, []);

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader
        crumbs={[
          { label: "Teacher", href: "/teacher" },
          { label: "Settings", href: "/teacher/settings" },
          { label: "Workspaces" },
        ]}
        title="Workspaces"
        sub="Teach on your own and at any number of institutions. Each workspace keeps its own classes, students, docs, rules and branding."
      />

      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <SpotlightCard variant="surface" className="overflow-hidden">
          <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-2">
            <div>
              <h2 className="font-sans font-semibold text-base text-char">Your workspaces</h2>
              <p className="text-xs text-stone mt-0.5">
                Switch between your personal workspace and connected institutions.
              </p>
            </div>
            {list && (
              <span className="text-xs font-medium rounded-full border border-line bg-paper px-2.5 py-0.5 text-stone">
                {list.length}
              </span>
            )}
          </div>
          <ul className="divide-y divide-line">
            {(list || []).map((w) => {
              const on =
                w.id === current ||
                (!list?.some((x) => x.id === current) && w.id === "personal");
              return (
                <li
                  key={w.id}
                  className="flex items-center gap-4 px-6 py-4 hover:bg-paper/60 transition-colors"
                >
                  <span
                    className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                      w.kind === "personal"
                        ? "bg-paper border border-line text-stone"
                        : "bg-rust/10 text-rust"
                    }`}
                  >
                    {w.kind === "personal" ? <User size={18} /> : <Building2 size={18} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-sans font-semibold text-sm text-char truncate">{w.name}</p>
                    <p className="text-xs text-stone mt-0.5">
                      {w.kind === "personal"
                        ? "Your own classes — full control"
                        : `${w.role} · ${w.classes || 0} assigned class${w.classes === 1 ? "" : "es"}${
                            w.advises ? ` · advisor of ${w.advises}` : ""
                          }`}
                    </p>
                  </div>
                  {on ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rust/10 text-rust px-3 py-1 text-xs font-medium shrink-0">
                      <Check size={12} /> Current
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchWorkspace(w.id, "/teacher/settings/institution")}
                      className={btn.ghost}
                    >
                      Switch <ArrowRight size={14} />
                    </button>
                  )}
                </li>
              );
            })}
            {list === null && (
              <li className="px-6 py-6 text-sm text-stone">Loading workspaces…</li>
            )}
          </ul>
        </SpotlightCard>

        <div className="space-y-5">
          <JoinWithCode role="teacher" />

          {!p.loading && !p.independent && p.institution && (
            <SpotlightCard variant="surface" className="p-6">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <h3 className="font-sans font-semibold text-base text-char">
                    Role at {p.institution.name}
                  </h3>
                  <p className="text-xs text-stone">{p.role?.name || "Teacher"}</p>
                </div>
              </div>
              <ul className="grid sm:grid-cols-2 gap-2.5 mt-4">
                {Object.entries(LABEL).map(([k, l]) => {
                  const ok = p.can(k as never);
                  return (
                    <li
                      key={k}
                      className={`flex items-center gap-2 text-xs ${ok ? "text-char" : "text-stone"}`}
                    >
                      {ok ? (
                        <Check size={14} className="text-emerald-600 shrink-0" />
                      ) : (
                        <X size={14} className="shrink-0 opacity-60" />
                      )}
                      {l}
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center justify-between mt-5 pt-4 border-t border-line">
                <p className="text-xs text-stone">Set by {p.institution.name}&apos;s admins.</p>
                <Link
                  href="/teacher/batches"
                  className="text-xs font-medium text-rust hover:underline inline-flex items-center gap-1"
                >
                  Assigned classes <ArrowRight size={12} />
                </Link>
              </div>
            </SpotlightCard>
          )}
        </div>
      </div>
    </div>
  );
}
