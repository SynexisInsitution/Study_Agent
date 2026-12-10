"use client";

import { useEffect, useMemo, useState } from "react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Branding } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Field, Textarea, Select, Toggle, Spinner, Badge } from "@/components/ui";

type EmailCfg = { provider: "default" | "ses"; fromName: string; fromEmail: string; replyTo: string; sesRegion: string };
type Template = { key: string; name: string; subject: string; html: string; enabled: boolean };

const SAMPLE: Record<string, string> = {
  inviterName: "Dr. Sharma", institutionName: "Your Institution", appName: "Synexis", link: "#",
  studentName: "Priya", batchName: "CSE 2026 – A", teacherName: "Prof. Rao", title: "Chapter 3 viva",
  date: "12 Dec, 10:00 AM", score: "8.5 / 10", message: "Mid-sem vivas start next Monday. Check your schedule.",
};
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);

export default function EmailPage() {
  const { me } = useAdmin();
  const { data, loading } = useGet<{ settings: { email: EmailCfg; templates: Template[]; branding?: Branding } }>("/api/admin/settings");
  const [cfg, setCfg] = useState<EmailCfg | null>(null);
  const [tpls, setTpls] = useState<Template[]>([]);
  const [active, setActive] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setCfg(data.settings.email);
    const seen = new Set<string>();
    setTpls((data.settings.templates || []).filter((t) => !seen.has(t.key) && !!seen.add(t.key)));
  }, [data]);

  const vars = useMemo(
    () => ({ ...SAMPLE, institutionName: me.institution.name, appName: me.branding?.appName || "Synexis" }),
    [me]
  );

  if (loading || !cfg) return <Spinner />;
  const t = tpls[active];
  const setT = (patch: Partial<Template>) => setTpls(tpls.map((x, i) => (i === active ? { ...x, ...patch } : x)));

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await api.patch("/api/admin/settings/email", cfg);
      await api.patch("/api/admin/settings/templates", { templates: tpls });
      setMsg("Saved");
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Email" sub="Sender details and the templates used for invites and notifications." action={<Button onClick={save} loading={busy}>Save</Button>} />
      {msg && <p className="text-sm mb-4">{msg}</p>}

      <Card className="p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-label font-semibold">Sender</h2>
          <Badge tone={cfg.provider === "ses" ? "brand" : "neutral"}>{cfg.provider === "ses" ? "Amazon SES" : "Default mailer"}</Badge>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Provider">
            <Select value={cfg.provider} onChange={(e) => setCfg({ ...cfg, provider: e.target.value as EmailCfg["provider"] })}>
              <option value="default">Default</option>
              <option value="ses">Amazon SES (coming soon)</option>
            </Select>
          </Field>
          <Field label="From name"><Input value={cfg.fromName} onChange={(e) => setCfg({ ...cfg, fromName: e.target.value })} placeholder={me.institution.name} /></Field>
          <Field label="From email"><Input value={cfg.fromEmail} onChange={(e) => setCfg({ ...cfg, fromEmail: e.target.value })} placeholder="no-reply@college.edu" /></Field>
          <Field label="Reply-to"><Input value={cfg.replyTo} onChange={(e) => setCfg({ ...cfg, replyTo: e.target.value })} /></Field>
        </div>
        {cfg.provider === "ses" && (
          <div className="mt-3 max-w-xs">
            <Field label="SES region" hint="Credentials and domain verification will be added with SES."><Input value={cfg.sesRegion} onChange={(e) => setCfg({ ...cfg, sesRegion: e.target.value })} placeholder="ap-south-1" /></Field>
          </div>
        )}
      </Card>

      <div className="grid lg:grid-cols-[220px_1fr] gap-4">
        <Card className="p-2 h-fit">
          {tpls.map((x, i) => (
            <button key={`${x.key}-${i}`} onClick={() => setActive(i)} className={`w-full text-left rounded-lg px-3 py-2 text-sm flex justify-between ${i === active ? "bg-brand/10 text-brand" : "hover:bg-paper"}`}>
              {x.name}
              {!x.enabled && <span className="text-xs text-stone">off</span>}
            </button>
          ))}
        </Card>

        {t && (
          <div className="grid xl:grid-cols-2 gap-4">
            <Card className="p-5 space-y-4">
              <Toggle checked={t.enabled} onChange={(v) => setT({ enabled: v })} label="Send this email" />
              <Field label="Subject"><Input value={t.subject} onChange={(e) => setT({ subject: e.target.value })} /></Field>
              <Field label="HTML body" hint={`Variables: ${Object.keys(SAMPLE).map((k) => `{{${k}}}`).join(" ")}`}>
                <Textarea rows={14} value={t.html} onChange={(e) => setT({ html: e.target.value })} />
              </Field>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-stone uppercase tracking-wide mb-3">Preview</p>
              <p className="text-sm"><span className="text-stone">Subject:</span> {fill(t.subject, vars)}</p>
              <div className="mt-3 rounded-lg border border-line bg-white overflow-hidden">
                <div className="px-4 py-2 text-white text-sm font-semibold" style={{ background: me.branding?.primaryColor || "#4f46e5" }}>
                  {me.branding?.appName || "Synexis"}
                </div>
                <iframe title="preview" sandbox="" className="w-full h-72" srcDoc={`<div style="font-family:system-ui;font-size:14px;padding:12px">${fill(t.html, vars)}</div>`} />
              </div>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
