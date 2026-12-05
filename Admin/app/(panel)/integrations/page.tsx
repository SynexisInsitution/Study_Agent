"use client";

import { useEffect, useState } from "react";
import api, { errMsg } from "@/lib/api";
import { useGet } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Field, Toggle, Spinner } from "@/components/ui";

type Integrations = {
  studentSelfSignup: boolean; allowIndependentTeachers: boolean; sharedContentLibrary: boolean;
  webhookUrl: string; allowedEmailDomains: string[];
};

// Controls how data flows between the institution, its teachers and the student app.
export default function IntegrationsPage() {
  const { data, loading } = useGet<{ settings: { integrations: Integrations } }>("/api/admin/settings");
  const [s, setS] = useState<Integrations | null>(null);
  const [domains, setDomains] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data?.settings.integrations) return;
    setS(data.settings.integrations);
    setDomains((data.settings.integrations.allowedEmailDomains || []).join(", "));
  }, [data]);

  if (loading || !s) return <Spinner />;

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const allowedEmailDomains = domains.split(/[,\s]+/).map((d) => d.trim().replace(/^@/, "").toLowerCase()).filter(Boolean);
      await api.patch("/api/admin/settings/integrations", { ...s, allowedEmailDomains });
      setMsg("Saved");
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Integrations & data flow" sub="What students and teachers can do, and where institution data goes." action={<Button onClick={save} loading={busy}>Save</Button>} />
      {msg && <p className="text-sm mb-4">{msg}</p>}
      <div className="space-y-4 max-w-2xl">
        <Card className="p-5 space-y-5">
          <h2 className="font-label font-semibold">Students</h2>
          <Toggle checked={s.studentSelfSignup} onChange={(v) => setS({ ...s, studentSelfSignup: v })}
            label="Allow student self-signup" hint="Students with an allowed email domain join automatically instead of waiting to be added to a class." />
          <Field label="Allowed email domains" hint="Comma-separated, e.g. college.edu, students.college.edu">
            <Input value={domains} onChange={(e) => setDomains(e.target.value)} />
          </Field>
        </Card>
        <Card className="p-5 space-y-5">
          <h2 className="font-label font-semibold">Teachers</h2>
          <Toggle checked={s.allowIndependentTeachers} onChange={(v) => setS({ ...s, allowIndependentTeachers: v })}
            label="Teachers keep independent classrooms" hint="Teachers can still run their own classrooms outside institution classes." />
          <Toggle checked={s.sharedContentLibrary} onChange={(v) => setS({ ...s, sharedContentLibrary: v })}
            label="Shared content library" hint="Documents uploaded by one institution teacher can be reused by others." />
        </Card>
        <Card className="p-5 space-y-3">
          <h2 className="font-label font-semibold">Webhook</h2>
          <Field label="Webhook URL" hint="Receives events like student added, class updated, viva completed (sending is wired on the backend later).">
            <Input value={s.webhookUrl} onChange={(e) => setS({ ...s, webhookUrl: e.target.value })} placeholder="https://erp.college.edu/hooks/study-agent" />
          </Field>
        </Card>
      </div>
    </>
  );
}
