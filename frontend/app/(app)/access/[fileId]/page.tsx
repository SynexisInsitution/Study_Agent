"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useManageAccess } from "@/src/access/[fileId]/hooks";
import { PageHeader } from "@/components/teacher/classrooms";
import { AccessSkeleton, StudentView, OwnerView, PermissionsTab } from "@/src/access/[fileId]/components";

export default function ManageAccessPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const router = useRouter();
  const a = useManageAccess(fileId);
  // ?view=sections → only the section editor (opened from a doc's "Add / edit sections")
  const sectionsOnly = useSearchParams().get("view") === "sections";

  return (
    <div className="h-full overflow-y-auto bg-paper text-char">
      <div className="w-full px-5 lg:px-8 py-6">
        {sectionsOnly ? (
          <div className="mb-6">
            <PageHeader
              crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Docs", href: "/teacher/docs" }, { label: a.fileName || "Doc", href: `/teacher/docs/${fileId}` }, { label: "Sections" }]}
              title="Manage sections"
              sub={a.fileName}
            />
          </div>
        ) : (
          <>
            <button onClick={() => router.back()} className="mb-4 inline-flex items-center gap-1 text-sm text-stone hover:text-char">
              <ArrowLeft size={16} /> Back
            </button>
            <div className="mb-1 flex items-center gap-2">
              <ShieldCheck className="text-rust" size={22} />
              <h1 className="font-label font-bold text-2xl tracking-tight">Manage access</h1>
            </div>
            <p className="mb-6 text-sm text-stone">{a.fileName}</p>
          </>
        )}

        {a.error && (
          <div className="mb-4 rounded-md bg-rust/10 px-3 py-2 text-sm text-rust">{a.error}</div>
        )}

        {a.loading ? (
          <AccessSkeleton />
        ) : a.isOwner === false ? (
          <StudentView sections={a.mySections} />
        ) : sectionsOnly ? (
          <PermissionsTab
            fileId={fileId}
            assignedTo={a.assignedTo}
            sections={a.sections}
            grantByEmail={a.grantByEmail}
            reload={a.reload}
            setError={a.setError}
          />
        ) : (
          <OwnerView
            fileId={fileId}
            tab={a.tab}
            setTab={a.setTab}
            assignedTo={a.assignedTo}
            sections={a.sections}
            grantByEmail={a.grantByEmail}
            reload={a.reload}
            setError={a.setError}
          />
        )}
      </div>
    </div>
  );
}
