"use client";

import { PageHeader } from "@/components/ui";
import UsageView from "@/components/UsageView";
import { useAdmin } from "@/lib/admin";

// Institution-wide usage: overall trend, then per batch (class) and per teacher
export default function UsagePage() {
  const { me } = useAdmin();
  return (
    <>
      <PageHeader title="Usage" crumbs={[{ label: "Admin", href: "/dashboard" }, { label: "Settings" }, { label: "Usage" }]}
        sub={`How ${me.institution.name} is using Synexis — overall, by batch and by teacher.`} />
      <UsageView url="/api/admin/usage" tabs={[{ kind: "batch", label: "By class" }, { kind: "teacher", label: "By teacher" }]}
        unitHref={(u) => (u.kind === "batch" ? `/batches/${u.id}` : u.kind === "teacher" ? `/teachers/${u.id}` : null)} />
    </>
  );
}
