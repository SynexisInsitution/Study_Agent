"use client";
import AssignedBatches from "@/components/teacher/AssignedBatches";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Layers, Users, Star } from "lucide-react";
import api from "@/lib/axios/api";
import { PageHeader, Empty } from "@/components/teacher/classrooms";

type B = { _id: string; classroomId?: string | null; name: string; code: string; year: string; isAdvisor: boolean; advisor: string | null; groups: { _id: string; name: string; members: number }[]; studentCount: number; teachers: string[] };

// Institution batches the admin assigned this teacher to (teachers can't create these)
export default function AssignedBatchesPage() {
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);
  useEffect(() => { api.get("/api/teacher/batches").then((r) => setData(r.data)).catch(() => setData({ batches: [], institution: null })); }, []);
  if (!data) {
    return (
      <div className="w-full px-5 lg:px-8 py-6 space-y-5 animate-pulse" aria-label="Loading assigned classes">
        <div className="space-y-2">
          <div className="h-3 w-48 rounded bg-line/70" />
          <div className="h-8 w-52 rounded-lg bg-line" />
          <div className="h-3 w-72 max-w-full rounded bg-line/60" />
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card p-6 space-y-4">
              <div className="flex gap-2">
                <div className="h-5 w-28 rounded-full bg-line/70" />
                <div className="h-5 w-20 rounded-full bg-line/50" />
              </div>
              <div className="h-5 w-44 rounded bg-line" />
              <div className="h-3 w-28 rounded bg-line/60" />
              <div className="h-3 w-36 rounded bg-line/50" />
            </div>
          ))}
        </div>
      </div>
    );
  }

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
