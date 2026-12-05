"use client";

import { Suspense } from "react";
import { GraduationCap, UsersRound, MailPlus, UserCheck, UserX } from "lucide-react";
import SubNav from "@/components/SubNav";
import { useGet } from "@/lib/admin";

type Counts = { total: number; invited: number; ungrouped: number; groups: number; requests: number };

export default function StudentsLayout({ children }: { children: React.ReactNode }) {
  const { data } = useGet<{ students: { status: string; groups: unknown[] }[]; total: number }>("/api/admin/students");
  const groups = useGet<{ groups: unknown[] }>("/api/admin/groups");
  const reqs = useGet<{ counts: Record<string, number> }>("/api/admin/join-requests?status=pending");
  const s = data?.students || [];
  const c: Counts = {
    total: data?.total ?? 0,
    invited: s.filter((x) => x.status === "invited").length,
    ungrouped: s.filter((x) => !x.groups.length).length,
    groups: groups.data?.groups.length ?? 0,
    requests: reqs.data?.counts?.pending ?? 0,
  };

  return (
    <Suspense>
      <SubNav
        title="Students"
        groups={[
          { items: [
            { href: "/students", label: "All students", icon: GraduationCap, count: c.total, exact: true },
            { href: "/students/groups", label: "Groups", icon: UsersRound, count: c.groups },
          ] },
          { title: "Enrolment", items: [
            { href: "/students/invitations", label: "Invitations", icon: MailPlus, count: c.invited, hint: "Added but not signed in yet" },
            { href: "/students/requests", label: "Join requests", icon: UserCheck, count: c.requests },
            { href: "/students?view=ungrouped", label: "Not in a group", icon: UserX, count: c.ungrouped },
          ] },
        ]}
      >
        {children}
      </SubNav>
    </Suspense>
  );
}
