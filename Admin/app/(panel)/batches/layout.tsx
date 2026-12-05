"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { LayoutGrid, Plus, Layers } from "lucide-react";
import SubNav from "@/components/SubNav";
import { useAdmin, useGet, BATCHES_CHANGED, type Batch } from "@/lib/admin";


export default function BatchesLayout({ children }: { children: React.ReactNode }) {
  const { can } = useAdmin();
  const { data, reload } = useGet<{ batches: Batch[] }>("/api/admin/batches");

  useEffect(() => {
    const h = () => reload();
    window.addEventListener(BATCHES_CHANGED, h);
    return () => window.removeEventListener(BATCHES_CHANGED, h);
  }, [reload]);

  const batches = data?.batches || [];
  return (
    <Suspense>
      <SubNav
        title="Batches"
        action={can("batches.manage") && (
          <Link href="/batches?new=1" className="text-stone hover:text-brand" aria-label="New batch" title="New batch"><Plus className="size-4" /></Link>
        )}
        groups={[
          { items: [{ href: "/batches", label: "All batches", icon: LayoutGrid, count: batches.length, exact: true }] },
          {
            title: batches.length ? "Your batches" : undefined,
            items: batches.map((b) => ({ href: `/batches/${b._id}`, label: b.name, icon: Layers, count: b.studentCount, hint: `${b.groups.length} groups · ${b.studentCount} students` })),
          },
        ]}
      >
        {children}
      </SubNav>
    </Suspense>
  );
}
