"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { BarChart, LineChart, Legend, PALETTE } from "@/components/teacher/charts";
import { Stat } from "@/components/teacher/classrooms";
import Dropdown from "@/components/ui/Dropdown";

export type Unit = {
  id: string; name: string; kind: "classroom" | "batch" | "teacher"; meta: string | null;
  students: number; activeStudents: number; activeRate: number; vivas: number; avgScore: number | null; chats: number; submissions: number;
  vivasRaised?: number; assignmentsCreated?: number; docsUploaded?: number;
  tokens?: number; cost?: number; teacherTokens?: number;
};
type TokSum = { tokens: number; input: number; output: number; cost: number };
export type Usage = {
  range: { days: number };
  totals: { students: number; activeStudents: number; activeRate: number; vivas: number; avgScore: number | null; chats: number; submissions: number; vivasRaised: number; assignmentsCreated: number; docsUploaded: number };
  series: { date: string; vivas: number; chats: number; submissions: number; active: number; tokens?: number; teacherTokens?: number; cost?: number }[];
  units: Unit[];
  tokens?: { available: boolean; reason: string | null; partial: boolean; workspaceScoped?: boolean; students: TokSum; teachers: TokSum };
};

export const fmtTokens = (n?: number) => (n == null ? "—" : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const fmtCost = (c?: number) => (c == null ? "—" : c < 0.01 && c > 0 ? "<$0.01" : `$${c.toFixed(2)}`);

const fmtDay = (d: string, days: number) => { const x = new Date(d); return days > 30 ? x.toLocaleDateString([], { day: "numeric", month: "short" }) : x.toLocaleDateString([], { day: "numeric", month: "short" }); };

/** Usage dashboard. `tabs` decides which unit kinds get a breakdown tab. */
export default function UsageView({ url, tabs, unitHref }: { url: string; tabs: { kind: Unit["kind"]; label: string }[]; unitHref?: (u: Unit) => string | null }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Unit["kind"] | "all">("all");
  const [sort, setSort] = useState<"activeRate" | "vivas" | "chats" | "tokens" | "name">("activeRate");

  useEffect(() => {
    let off = false;
    const t = setTimeout(() => { if (!off) setData(null); }, 0);
    api.get(url, { params: { days } })
      .then((r) => { if (!off) setData(r.data); })
      .catch((e) => { if (!off) setError(e?.response?.data?.message || "Couldn't load usage"); });
    return () => { off = true; clearTimeout(t); };
  }, [url, days]);

  // Thin out x-labels so long ranges stay readable
  const chart = useMemo(() => {
    if (!data) return null;
    const step = data.series.length > 31 ? 7 : data.series.length > 14 ? 3 : 1;
    const labels = data.series.map((d, i) => (i % step === 0 || i === data.series.length - 1 ? fmtDay(d.date, days) : ""));
    return { labels, s: data.series };
  }, [data, days]);

  const rows = useMemo(() => {
    const list = (data?.units || []).filter((u) => tab === "all" || u.kind === tab);
    return [...list].sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : ((b[sort] as number) || 0) - ((a[sort] as number) || 0));
  }, [data, tab, sort]);

  if (error) return <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;

  const t = data?.totals;
  const showTeacher = t && (t.vivasRaised || t.assignmentsCreated || t.docsUploaded || tabs.some((x) => x.kind === "teacher"));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone">Activity in the last <b className="text-char">{days} days</b>.</p>
        <div className="flex border border-line rounded-lg overflow-hidden text-sm font-label">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={`px-3.5 py-2 cursor-pointer ${days === d ? "bg-rust text-paper-2" : "text-stone hover:text-char bg-paper-2"}`}>{d}d</button>
          ))}
        </div>
      </div>

      {!data || !chart ? <div className="py-20 flex justify-center"><Loader size={44} /></div> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Active students" value={`${t!.activeStudents}/${t!.students}`} hint={`${t!.activeRate}% did something`} />
            <Stat label="Vivas completed" value={t!.vivas} hint={t!.avgScore == null ? "no scores yet" : `average ${t!.avgScore}%`} />
            <Stat label="AI study chats" value={t!.chats} hint="questions students asked" />
            <Stat label="Submissions" value={t!.submissions} hint="written assignments" />
          </div>
          {showTeacher && (
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Vivas raised" value={t!.vivasRaised} />
              <Stat label="Assignments created" value={t!.assignmentsCreated} />
              <Stat label="Docs uploaded" value={t!.docsUploaded} />
            </div>
          )}

          <TokenBlock data={data} labels={chart.labels} />

          <div className="grid xl:grid-cols-[1.4fr_1fr] gap-4">
            <div className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-label font-semibold">Daily activity</h3>
                <Legend items={[{ name: "Vivas", color: PALETTE[0] }, { name: "AI chats", color: PALETTE[1] }, { name: "Submissions", color: PALETTE[2] }]} />
              </div>
              <BarChart labels={chart.labels} series={[
                { name: "Vivas", values: chart.s.map((d) => d.vivas), color: PALETTE[0] },
                { name: "AI chats", values: chart.s.map((d) => d.chats), color: PALETTE[1] },
                { name: "Submissions", values: chart.s.map((d) => d.submissions), color: PALETTE[2] },
              ]} height={220} />
            </div>
            <div className="card p-5">
              <h3 className="font-label font-semibold mb-3">Active students per day</h3>
              <LineChart labels={chart.labels} series={[{ name: "Active", values: chart.s.map((d) => d.active), color: PALETTE[3] }]}
                yMax={Math.max(5, ...chart.s.map((d) => d.active))} suffix="" height={220} />
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-line">
              <div className="flex gap-5">
                {([["all", "All"], ...tabs.map((x) => [x.kind, x.label])] as [Unit["kind"] | "all", string][]).map(([k, l]) => (
                  <button key={k} onClick={() => setTab(k)} className={`-mb-3 pb-3 font-label text-sm border-b-2 cursor-pointer ${tab === k ? "border-rust text-char font-semibold" : "border-transparent text-stone hover:text-char"}`}>
                    {l} <span className="text-stone font-normal">({(data.units || []).filter((u) => k === "all" || u.kind === k).length})</span>
                  </button>
                ))}
              </div>
              <Dropdown
                value={sort}
                onChange={(v) => setSort(v as typeof sort)}
                label="Sort usage"
                align="right"
                options={[
                  { value: "activeRate", label: "Most active" },
                  { value: "vivas", label: "Most vivas" },
                  { value: "chats", label: "Most AI chats" },
                  ...(data.tokens?.available ? [{ value: "tokens" as const, label: "Most tokens" }] : []),
                  { value: "name", label: "Name" },
                ]}
              />
            </div>
            {!rows.length ? <p className="px-5 py-10 text-sm text-stone text-center">Nothing to show yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium w-44">Active students</th>
                    <th className="px-4 py-3 font-medium text-right">Vivas</th>
                    <th className="px-4 py-3 font-medium text-right">Avg</th>
                    <th className="px-4 py-3 font-medium text-right">AI chats</th>
                    <th className="px-4 py-3 font-medium text-right">Submissions</th>
                    {rows.some((r) => r.vivasRaised != null) && <th className="px-4 py-3 font-medium text-right">Raised</th>}
                    {data.tokens?.available && <th className="px-4 py-3 font-medium text-right">Tokens</th>}
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((u) => {
                      const href = unitHref?.(u);
                      return (
                        <tr key={u.kind + u.id} className="hover:bg-paper/50">
                          <td className="px-5 py-3">
                            {href ? <Link href={href} className="font-medium hover:text-rust">{u.name}</Link> : <span className="font-medium">{u.name}</span>}
                            <p className="text-xs text-stone capitalize">{u.kind}{u.meta === "advisor" ? " · you advise" : u.meta ? ` · ${u.meta}` : ""}</p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${u.activeRate}%` }} /></div>
                              <span className="font-label text-xs text-stone w-16 text-right">{u.activeStudents}/{u.students}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-label">{u.vivas}</td>
                          <td className="px-4 py-3 text-right font-label">{u.avgScore == null ? "—" : `${u.avgScore}%`}</td>
                          <td className="px-4 py-3 text-right font-label">{u.chats}</td>
                          <td className="px-4 py-3 text-right font-label">{u.submissions}</td>
                          {rows.some((r) => r.vivasRaised != null) && <td className="px-4 py-3 text-right font-label">{u.vivasRaised ?? "—"}</td>}
                          {data.tokens?.available && (
                            <td className="px-4 py-3 text-right font-label" title={u.teacherTokens != null ? `Students ${fmtTokens(u.tokens)} · Teacher ${fmtTokens(u.teacherTokens)}` : `Cost ${fmtCost(u.cost)}`}>
                              {fmtTokens((u.tokens || 0) + (u.teacherTokens || 0))}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** AI token usage (from Langfuse). Shows a setup note when tracking isn't connected. */
function TokenBlock({ data, labels }: { data: Usage; labels: string[] }) {
  const t = data.tokens;
  if (!t) return null;
  if (!t.available) {
    return (
      <div className="card p-5 flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-lg bg-paper border border-line flex items-center justify-center font-label text-xs text-stone">AI</span>
        <div>
          <p className="font-label font-semibold">AI token usage isn&apos;t connected</p>
          <p className="text-sm text-stone mt-0.5">
            {t.reason === "not_configured"
              ? "Token and cost tracking comes from Langfuse. Add LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to the backend .env and restart; new AI activity will show here."
              : "Couldn't reach Langfuse right now. Activity numbers below are still accurate."}
          </p>
        </div>
      </div>
    );
  }
  const total = t.students.tokens + t.teachers.tokens;
  return (
    <div className="grid xl:grid-cols-[1fr_1.4fr] gap-4">
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-label font-semibold">AI tokens</h3>
          {t.partial && <span className="text-[11px] text-amber-700">partial — some users not counted</span>}
        </div>
        <p className="font-label font-bold text-[32px] leading-none mt-3">{fmtTokens(total)}</p>
        <p className="text-xs text-stone mt-1">≈ {fmtCost(t.students.cost + t.teachers.cost)} estimated cost</p>
        <div className="mt-5 space-y-3">
          {[["Students", t.students, PALETTE[1]], ["Teachers", t.teachers, PALETTE[0]]].map(([label, v, color]) => {
            const val = v as TokSum;
            return (
              <div key={label as string}>
                <div className="flex justify-between text-xs mb-1"><span className="text-stone">{label as string}</span><span className="font-label">{fmtTokens(val.tokens)} · {fmtCost(val.cost)}</span></div>
                <div className="h-2 rounded-full bg-line"><div className="h-full rounded-full" style={{ width: `${total ? (val.tokens / total) * 100 : 0}%`, background: color as string }} /></div>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-stone mt-4">In {fmtTokens(t.students.input + t.teachers.input)} · out {fmtTokens(t.students.output + t.teachers.output)}. From Langfuse; may lag a few minutes.</p>
        {t.workspaceScoped === false && <p className="text-[11px] text-amber-700 mt-1">Teacher tokens include all of a teacher&apos;s workspaces (per-workspace split appears for new activity once Langfuse tags are available).</p>}
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-label font-semibold">Tokens per day</h3>
          <Legend items={[{ name: "Students", color: PALETTE[1] }, { name: "Teachers", color: PALETTE[0] }]} />
        </div>
        <BarChart labels={labels} series={[
          { name: "Students", values: data.series.map((d) => d.tokens || 0), color: PALETTE[1] },
          { name: "Teachers", values: data.series.map((d) => d.teacherTokens || 0), color: PALETTE[0] },
        ]} height={200} />
      </div>
    </div>
  );
}
