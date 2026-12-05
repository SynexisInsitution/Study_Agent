"use client";

import Link from "next/link";
import { Building2, ShieldCheck, Check, X } from "lucide-react";
import { PageHeader } from "@/components/teacher/classrooms";
import JoinWithCode from "@/components/JoinWithCode";
import { useTeacherPolicy } from "@/lib/teacherPolicy";

const LABEL: Record<string, string> = {
  "classrooms.create": "Create classrooms", "classrooms.delete": "Delete classrooms", "groups.manage": "Manage your batches",
  "classrooms.direct": "Add students directly to classrooms", "students.external": "Add students outside the institution list",
};

export default function TeacherInstitutionPage() {
  const p = useTeacherPolicy();
  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5 max-w-4xl">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Settings", href: "/teacher/settings" }, { label: "Institution" }]}
        title="Institution" sub="Work independently, or join your school or college on Synexis." />

      {p.loading ? null : p.independent ? (
        <>
          <div className="card p-5 flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-paper border border-line shrink-0 flex items-center justify-center text-stone"><Building2 size={18} /></span>
            <div><p className="font-label font-semibold">You&apos;re teaching independently</p><p className="text-sm text-stone">Everything you create stays yours. Join an institution to get its classes, roles and branding.</p></div>
          </div>
          <JoinWithCode role="teacher" />
        </>
      ) : (
        <>
          <div className="card p-6">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust shrink-0 flex items-center justify-center"><Building2 size={18} /></span>
              <div>
                <p className="font-label font-bold text-lg">{p.institution?.name}</p>
                <p className="text-sm text-stone inline-flex items-center gap-1"><ShieldCheck size={13} /> Your role: {p.role?.name || "Teacher"}</p>
              </div>
            </div>
            <div className="mt-5 pt-5 border-t border-line">
              <p className="text-xs font-medium text-stone mb-2">What your role allows</p>
              <ul className="grid sm:grid-cols-2 gap-2">
                {Object.entries(LABEL).map(([k, l]) => {
                  const on = p.can(k as never);
                  return <li key={k} className={`flex items-center gap-2 text-sm ${on ? "" : "text-stone"}`}>{on ? <Check size={15} className="text-[#2f6f6a]" /> : <X size={15} />}{l}</li>;
                })}
              </ul>
              <p className="text-xs text-stone mt-4">Your institution&apos;s admins set this. Ask them if you need more access.</p>
            </div>
          </div>
          <Link href="/teacher/batches" className="card p-5 block hover:border-rust transition-colors">
            <p className="font-label font-semibold">Assigned classes →</p>
            <p className="text-sm text-stone">Classes your institution assigned you to, with results for each.</p>
          </Link>
        </>
      )}
    </div>
  );
}
