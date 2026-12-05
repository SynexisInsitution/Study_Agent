"use client";

import Link from "next/link";
import { Users, GraduationCap, Layers, Mail, ShieldCheck, AlertTriangle } from "lucide-react";
import { useAdmin, useGet, useTeachers } from "@/lib/admin";
import { Card, PageHeader, Spinner, ErrorNote, Badge } from "@/components/ui";

type Overview = {
  stats: { teachers: number; students: number; batches: number; classrooms: number; pendingInvites: number; admins: number; batchesWithoutAdvisor: number };
  recentBatches: { _id: string; name: string; students: number; teachers: number; advisorId: string | null }[];
};

export default function Dashboard() {
  const { me, can } = useAdmin();
  const { data, error, loading } = useGet<Overview>(can("dashboard.view") ? "/api/admin/overview" : null);
  const { nameOf } = useTeachers();

  if (!can("dashboard.view")) return <PageHeader title={`Welcome, ${me.user.name}`} sub="Use the sidebar to get started." />;
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const s = data.stats;

  const tiles = [
    { label: "Students", value: s.students, icon: GraduationCap, href: "/students" },
    { label: "Teachers", value: s.teachers, icon: Users, href: "/teachers" },
    { label: "Batches", value: s.batches, icon: Layers, href: "/batches" },
    { label: "Pending invites", value: s.pendingInvites, icon: Mail, href: "/teachers" },
    { label: "Admin users", value: s.admins, icon: ShieldCheck, href: "/roles" },
  ];

  return (
    <>
      <PageHeader title={me.institution.name} sub={`Signed in as ${me.role.name}`} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <Link key={label} href={href}>
            <Card className="p-4 hover:border-brand/40 transition">
              <Icon className="size-4 text-stone" />
              <p className="text-2xl font-semibold mt-2 tabular-nums">{value}</p>
              <p className="text-xs text-stone">{label}</p>
            </Card>
          </Link>
        ))}
      </div>

      {s.batchesWithoutAdvisor > 0 && (
        <Card className="p-4 mb-6 flex items-center gap-3 border-amber-200 bg-amber-50">
          <AlertTriangle className="size-4 text-amber-700" />
          <p className="text-sm text-amber-900">
            {s.batchesWithoutAdvisor} batch{s.batchesWithoutAdvisor > 1 ? "es have" : " has"} no faculty advisor.{" "}
            <Link href="/batches" className="underline">Assign one</Link>
          </p>
        </Card>
      )}

      <Card>
        <div className="px-5 py-4 border-b border-line flex justify-between items-center">
          <h2 className="font-medium">Recently updated batches</h2>
          <Link href="/batches" className="text-sm text-brand">All batches</Link>
        </div>
        {data.recentBatches.length === 0 ? (
          <p className="text-sm text-stone p-5">No batches yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.recentBatches.map((b) => (
              <li key={b._id}>
                <Link href={`/batches/${b._id}`} className="flex items-center justify-between px-5 py-3 hover:bg-paper">
                  <span className="font-medium text-sm">{b.name}</span>
                  <span className="flex items-center gap-2 text-xs text-stone">
                    {b.students} students · {b.teachers} teachers ·{" "}
                    {b.advisorId ? <>Advisor: {nameOf(b.advisorId)}</> : <Badge tone="warn">No advisor</Badge>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
