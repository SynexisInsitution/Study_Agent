"use client";
import AssignedBatches from "@/components/teacher/AssignedBatches";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Layers, Users, Star } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty } from "@/components/teacher/classrooms";

type B = { _id: string; classroomId?: string | null; name: string; code: string; year: string; isAdvisor: boolean; advisor: string | null; groups: { _id: string; name: string; members: number }[]; studentCount: number; teachers: string[] };

// Institution batches the admin assigned this teacher to (teachers can't create these)
export default function AssignedBatchesPage() {
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);
  useEffect(() => { api.get("/api/teacher/batches").then((r) => setData(r.data)).catch(() => setData({ batches: [], institution: null })); }, []);
  if (!data) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "Assigned classes" }]}
        title="Assigned classes"
        sub={data.institution ? `Classes ${data.institution.name} assigned you to. Open one to see results for the whole class.` : "Classes come from your institution's admin panel."} />

      {!data.institution ? (
        <Empty title="You're teaching independently">Join an institution with its code (on your home page) to get assigned to its classes.</Empty>
      ) : !data.batches.length ? (
        <Empty title="No classes yet">Your institution hasn&apos;t assigned you to a class. Ask an admin to add you from the class&apos;s page.</Empty>
      ) : (
        <AssignedBatches />
      )}
    </div>
  );
}
