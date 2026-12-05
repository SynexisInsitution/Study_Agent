"use client";

import { PageHeader } from "@/components/teacher/classrooms";
import UsageView from "@/components/teacher/UsageView";

export default function TeacherUsagePage() {
  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Settings", href: "/teacher/settings" }, { label: "Usage" }]}
        title="Usage" sub="How much your students and you are using Synexis — per classroom and per assigned class." />
      <UsageView url="/api/teacher/usage" tabs={[{ kind: "classroom", label: "Classrooms" }, { kind: "batch", label: "Assigned classes" }]}
        unitHref={(u) => (u.kind === "classroom" ? `/teacher/classrooms/${u.id}` : `/teacher/batches/${u.id}`)} />
    </div>
  );
}
