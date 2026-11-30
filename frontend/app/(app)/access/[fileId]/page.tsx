"use client";

import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useManageAccess } from "@/src/access/[fileId]/hooks";
import { AccessSkeleton, StudentView, OwnerView } from "@/src/access/[fileId]/components";

export default function ManageAccessPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const router = useRouter();
  const a = useManageAccess(fileId);

  return (
    <div className="h-full overflow-y-auto bg-paper text-char">
      <div className="w-full px-5 lg:px-8 py-6">
        <button
          onClick={() => router.back()}
          className="mb-4 inline-flex items-center gap-1 text-sm text-stone hover:text-char"
        >
          <ArrowLeft size={16} /> Back
        </button>

        <div className="mb-1 flex items-center gap-2">
          <ShieldCheck className="text-rust" size={22} />
          <h1 className="font-label font-bold text-2xl tracking-tight">Manage access</h1>
        </div>
        <p className="mb-6 text-sm text-stone">{a.fileName}</p>

        {a.error && (
          <div className="mb-4 rounded-md bg-rust/10 px-3 py-2 text-sm text-rust">{a.error}</div>
        )}

        {a.loading ? (
          <AccessSkeleton />
        ) : a.isOwner === false ? (
          <StudentView sections={a.mySections} />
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
