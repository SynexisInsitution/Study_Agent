"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Loader2, Mail } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn } from "@/components/teacher/classrooms";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

type Pref = { inApp: boolean; email: boolean };
type Data = {
  types: { key: string; label: string; desc: string }[];
  prefs: Record<string, Pref>;
  unread: number;
};

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors cursor-pointer ${
        on ? "bg-rust" : "bg-line"
      }`}
    >
      <span
        className={`block size-4 rounded-full bg-white shadow-xs transition-transform ${
          on ? "translate-x-4" : ""
        }`}
      />
    </button>
  );
}

export default function TeacherNotificationsPage() {
  const [d, setD] = useState<Data | null>(null);
  const [prefs, setPrefs] = useState<Record<string, Pref>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api
      .get("/api/me/notification-prefs")
      .then((r) => {
        setD(r.data);
        setPrefs(r.data.prefs);
      })
      .catch(() => {});
  }, []);

  if (!d) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader size={48} />
      </div>
    );
  }

  const dirty = JSON.stringify(prefs) !== JSON.stringify(d.prefs);
  const flip = (k: string, f: keyof Pref) => {
    setPrefs({ ...prefs, [k]: { ...prefs[k], [f]: !prefs[k][f] } });
    if (msg) setMsg("");
  };
  const save = async () => {
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.put("/api/me/notification-prefs", { prefs });
      setD({ ...d, prefs: data.prefs });
      setPrefs(data.prefs);
      setMsg("Saved");
    } catch {
      setMsg("Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  const readAll = async () => {
    await api.post("/api/notifications/read-all").catch(() => {});
    setD({ ...d, unread: 0 });
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader
        crumbs={[
          { label: "Teacher", href: "/teacher" },
          { label: "Settings", href: "/teacher/settings" },
          { label: "Notifications" },
        ]}
        title="Notifications"
        sub="Choose what you hear about, and where."
      />

      <SpotlightCard variant="surface" className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-rust/10 text-rust shrink-0 flex items-center justify-center">
            <Bell size={18} />
          </span>
          <div>
            <p className="font-sans font-semibold text-base text-char">
              {d.unread ? `${d.unread} unread` : "You're all caught up"}
            </p>
            <p className="text-xs text-stone mt-0.5">
              In-app notifications appear in the bell icon in the top bar.
            </p>
          </div>
        </div>
        {d.unread > 0 && (
          <button type="button" onClick={readAll} className={btn.ghost}>
            Mark all as read
          </button>
        )}
      </SpotlightCard>

      <SpotlightCard variant="surface" className="overflow-hidden">
        <div className="grid grid-cols-[1fr_88px_88px] items-center px-6 py-3.5 border-b border-line bg-paper/60 font-label text-[11px] uppercase tracking-[0.12em] text-stone">
          <span>Notify me about</span>
          <span className="text-center inline-flex items-center justify-center gap-1.5">
            <Bell size={12} /> In app
          </span>
          <span className="text-center inline-flex items-center justify-center gap-1.5">
            <Mail size={12} /> Email
          </span>
        </div>
        <ul className="divide-y divide-line">
          {d.types.map((t) => (
            <li
              key={t.key}
              className="grid grid-cols-[1fr_88px_88px] items-center px-6 py-4 hover:bg-paper/50 transition-colors"
            >
              <span className="pr-4">
                <span className="block font-sans text-sm font-medium text-char">{t.label}</span>
                <span className="block text-xs text-stone mt-0.5">{t.desc}</span>
              </span>
              <span className="flex justify-center">
                <Switch
                  on={prefs[t.key]?.inApp}
                  onChange={() => flip(t.key, "inApp")}
                  label={`${t.label} in app`}
                />
              </span>
              <span className="flex justify-center">
                <Switch
                  on={prefs[t.key]?.email}
                  onChange={() => flip(t.key, "email")}
                  label={`${t.label} by email`}
                />
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-t border-line bg-paper/40">
          <span className="text-xs text-stone">
            Email notifications start once email delivery is set up.
          </span>
          <div className="flex items-center gap-3">
            {msg && (
              <span
                className={`text-xs inline-flex items-center gap-1 ${
                  msg === "Saved" ? "text-emerald-600" : "text-rust"
                }`}
              >
                {msg === "Saved" && <Check size={13} />}
                {msg}
              </span>
            )}
            <button type="button" onClick={save} disabled={!dirty || busy} className={btn.primary}>
              {busy && <Loader2 size={15} className="animate-spin" />} Save changes
            </button>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
