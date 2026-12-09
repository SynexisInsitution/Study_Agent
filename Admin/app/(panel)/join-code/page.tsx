"use client";

import { useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import api from "@/lib/api";
import { useAdmin, useGet } from "@/lib/admin";
import { Card, PageHeader, Button } from "@/components/ui";
import JoinRequests from "./JoinRequests";

type Dept = { _id: string; name: string; code?: string; joinCode: string | null };
type CodeResp = { scope: "institution" | "department"; joinCode: string; departmentId?: string; departmentName?: string; departments: Dept[] };

// Suggested by Claude: Admin sees the institution code + each department's code; HOD sees their department code (spec §6B)
function CodeCard({ label, sub, code, onRegen }: { label: string; sub?: string; code?: string | null; onRegen?: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-xs font-medium text-stone uppercase tracking-wide">{label}</p>
        <p className="font-label text-3xl font-bold tracking-[0.25em] mt-1">{code || "······"}</p>
        {sub && <p className="text-xs text-stone mt-1">{sub}</p>}
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={copy}><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</Button>
        {onRegen && (
          <Button variant="ghost" onClick={() => { if (confirm("Generate a new code? The old one stops working.")) onRegen(); }}>
            <RefreshCw className="size-4" /> New code
          </Button>
        )}
      </div>
    </Card>
  );
}

export default function JoinCodePage() {
  const { can } = useAdmin();
  const code = useGet<CodeResp>("/api/admin/join-code");
  const isDept = code.data?.scope === "department";
  const regen = async (departmentId?: string) => {
    await api.post("/api/admin/join-code/regenerate", departmentId ? { departmentId } : {});
    code.reload();
  };
  const otherDepts = (code.data?.departments || []).filter((d) => !isDept || d._id !== code.data?.departmentId);

  return (
    <>
      <PageHeader
        title="Join code & requests"
        sub={isDept
          ? "Teachers who enter your department code join the institution straight away and are added to your department."
          : "Teachers who enter a code join straight away (a department code also adds them to that department). Students who enter the institution code send a request you review below."}
      />

      <div className="space-y-3">
        {isDept ? (
          <CodeCard label={`Department join code · ${code.data?.departmentName || ""}`} code={code.data?.joinCode} onRegen={() => regen(code.data?.departmentId)} />
        ) : (
          <CodeCard label="Institution join code" code={code.data?.joinCode} onRegen={can("teachers.manage") ? () => regen() : undefined} />
        )}
        {otherDepts.map((d) => (
          <CodeCard key={d._id} label={`Department join code · ${d.name}`} sub="Teachers joining with this code are added to this department." code={d.joinCode} onRegen={() => regen(d._id)} />
        ))}
      </div>

      <JoinRequests />
    </>
  );
}
