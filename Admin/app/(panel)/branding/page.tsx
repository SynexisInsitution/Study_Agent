"use client";

import { useEffect, useState } from "react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Branding } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Field, Toggle, Spinner } from "@/components/ui";

export default function BrandingPage() {
  const { refresh } = useAdmin();
  const { data, loading } = useGet<{ settings: { branding: Branding } }>("/api/admin/settings");
  const [b, setB] = useState<Branding | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { if (data?.settings.branding) setB(data.settings.branding); }, [data]);
  if (loading || !b) return <Spinner />;
  const set = (k: keyof Branding, v: string | boolean) => setB({ ...b, [k]: v });

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await api.patch("/api/admin/settings/branding", b);
      await refresh();
      setMsg("Saved");
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="White label" sub="Your name, logo and colours across the admin panel, student app and emails." action={<Button onClick={save} loading={busy}>Save</Button>} />
      {msg && <p className="text-sm mb-4">{msg}</p>}
      <div className="grid lg:grid-cols-[1fr_320px] gap-4">
        <Card className="p-5 space-y-4">
          <Field label="App name"><Input value={b.appName} onChange={(e) => set("appName", e.target.value)} /></Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Logo URL"><Input value={b.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://…/logo.png" /></Field>
            <Field label="Favicon URL"><Input value={b.faviconUrl} onChange={(e) => set("faviconUrl", e.target.value)} /></Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {(["primaryColor", "accentColor"] as const).map((k) => (
              <Field key={k} label={k === "primaryColor" ? "Primary colour" : "Accent colour"}>
                <div className="flex gap-2">
                  <input type="color" value={b[k]} onChange={(e) => set(k, e.target.value)} className="h-9 w-12 rounded border border-line" />
                  <Input value={b[k]} onChange={(e) => set(k, e.target.value)} />
                </div>
              </Field>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Support email"><Input value={b.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} /></Field>
            <Field label="Custom domain" hint="DNS setup comes later."><Input value={b.customDomain} onChange={(e) => set("customDomain", e.target.value)} placeholder="learn.yourcollege.edu" /></Field>
          </div>
          <Toggle checked={b.hidePoweredBy} onChange={(v) => set("hidePoweredBy", v)} label='Hide "Powered by Study Agent"' />
        </Card>

        <Card className="p-5 h-fit">
          <p className="text-xs font-medium text-stone uppercase tracking-wide mb-3">Preview</p>
          <div className="rounded-lg border border-line overflow-hidden">
            <div className="px-4 py-3 flex items-center gap-2 text-white" style={{ background: b.primaryColor }}>
              {b.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={b.logoUrl} alt="" className="size-6 rounded bg-white object-contain" />
                : <div className="size-6 rounded bg-white/25 grid place-items-center text-xs font-bold">{b.appName[0]}</div>}
              <span className="font-semibold text-sm">{b.appName}</span>
            </div>
            <div className="p-4 bg-white space-y-2">
              <div className="h-2 w-3/4 rounded bg-line" />
              <div className="h-2 w-1/2 rounded bg-line" />
              <button className="mt-2 rounded-md px-3 py-1.5 text-xs text-white" style={{ background: b.accentColor }}>Start studying</button>
            </div>
          </div>
          {!b.hidePoweredBy && <p className="text-[11px] text-stone text-center mt-2">Powered by Study Agent</p>}
        </Card>
      </div>
    </>
  );
}
