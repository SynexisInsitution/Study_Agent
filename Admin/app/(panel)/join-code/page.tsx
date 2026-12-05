"use client";

import { useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import api from "@/lib/api";
import { useAdmin, useGet } from "@/lib/admin";
import { Card, PageHeader, Button } from "@/components/ui";
import JoinRequests from "./JoinRequests";

// Institution join code — shared with students/teachers so they can request to join
export default function JoinCodePage() {
  const { can, me } = useAdmin();
  const manage = can("students.manage") && me.role.key !== "faculty_advisor";
  const code = useGet<{ joinCode: string }>("/api/admin/join-code");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!code.data) return;
    await navigator.clipboard.writeText(code.data.joinCode).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <PageHeader title="Join code & requests" sub="Students and teachers enter this code in Synexis (at sign-up or later) to request to join your institution. Review their requests below." />

      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-stone uppercase tracking-wide">Institution join code</p>
          <p className="font-label text-3xl font-bold tracking-[0.25em] mt-1">{code.data?.joinCode || "······"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={copy}><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</Button>
          {manage && (
            <Button variant="ghost" onClick={async () => { if (confirm("Generate a new code? The old one stops working.")) { await api.post("/api/admin/join-code/regenerate"); code.reload(); } }}>
              <RefreshCw className="size-4" /> New code
            </Button>
          )}
        </div>
      </Card>

      <JoinRequests />
    </>
  );
}
