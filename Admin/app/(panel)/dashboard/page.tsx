"use client";

import Link from "next/link";
import { Users, GraduationCap, Layers, Mail, AlertTriangle, BookOpen } from "lucide-react";
import { useAdmin, useGet, useTeachers } from "@/lib/admin";
import { Card, PageHeader, Spinner, ErrorNote, Badge, Stat } from "@/components/ui";

type Overview = {
  stats: { teachers: number; students: number; groups: number; courses?: number; batches: number; pendingInvites: number; admins: number; batchesWithoutAdvisor: number };
  recentBatches: { _id: string; name: string; groups: number; teachers: number; advisorId: string | null }[];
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
    { label: "Courses", value: s.courses ?? 0, icon: BookOpen, href: "/batches/courses" },
    { label: "Classes", value: s.batches, icon: Layers, href: "/batches" },
    { label: "Teachers", value: s.teachers, icon: Users, href: "/teachers" },
    { label: "Pending invites", value: s.pendingInvites, icon: Mail, href: "/teachers" },
  ];

  return (
    <>
      <PageHeader title={me.institution.name} sub={`Signed in as ${me.role.name}`} crumbs={[{ label: "Admin" }, { label: "Overview" }]} />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-6">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <Stat key={label} label={label} value={value} icon={Icon} href={href} />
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

      <Card className="p-5">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-sans font-semibold text-[15px] tracking-tight">Recently updated classes</h2>
          <Link href="/batches" className="text-sm text-brand hover:underline">All classes →</Link>
        </div>
        {data.recentBatches.length === 0 ? (
          <p className="text-sm text-stone">No classes yet.</p>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
            {data.recentBatches.map((b) => (
              <Link
                key={b._id}
                href={`/batches/${b._id}`}
                className="group shrink-0 w-[260px] sm:w-[275px] snap-start rounded-xl border border-line bg-paper p-4 hover:border-brand/40 hover:-translate-y-0.5 transition-all flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate text-char group-hover:text-brand transition-colors">{b.name}</p>
                    <p className="text-[11px] text-stone truncate mt-0.5">
                      {b.advisorId ? `Advisor: ${nameOf(b.advisorId)}` : "No advisor assigned"}
                    </p>
                  </div>
                  {!b.advisorId && <Badge tone="warn">No advisor</Badge>}
                </div>
                <div className="mt-4 pt-2.5 border-t border-line grid grid-cols-2 gap-2 text-[11px] text-stone">
                  <span><b className="text-char font-medium tabular-nums">{b.groups}</b> groups</span>
                  <span className="text-right"><b className="text-char font-medium tabular-nums">{b.teachers}</b> teachers</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
