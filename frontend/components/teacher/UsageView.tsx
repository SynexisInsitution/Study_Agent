"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { BarChart, LineChart, Legend, PALETTE } from "@/components/teacher/charts";
import { Stat } from "@/components/teacher/classrooms";

export type Unit = {
  id: string; name: string; kind: "classroom" | "batch" | "teacher"; meta: string | null;
  students: number; activeStudents: number; activeRate: number; vivas: number; avgScore: number | null; chats: number; submissions: number;
  vivasRaised?: number; assignmentsCreated?: number; docsUploaded?: number;
};
export type Usage = {
  range: { days: number };
  totals: { students: number; activeStudents: number; activeRate: number; vivas: number; avgScore: number | null; chats: number; submissions: number; vivasRaised: number; assignmentsCreated: number; docsUploaded: number };
  series: { date: string; vivas: number; chats: number; submissions: number; active: number }[];
  units: Unit[];
};

const fmtDay = (d: string, days: number) => { const x = new Date(d); return days > 30 ? x.toLocaleDateString([], { day: "numeric", month: "short" }) : x.toLocaleDateString([], { day: "numeric", month: "short" }); };

/** Usage dashboard. `tabs` decides which unit kinds get a breakdown tab. */
export default function UsageView({ url, tabs, unitHref }: { url: string; tabs: { kind: Unit["kind"]; label: string }[]; unitHref?: (u: Unit) => string | null }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Unit["kind"] | "all">("all");
  const [sort, setSort] = useState<"activeRate" | "vivas" | "chats" | "name">("activeRate");

  useEffect(() => {
    setData(null);
    api.get(url, { params: { days } }).then((r) => setData(r.data)).catch((e) => setError(e?.response?.data?.message || "Couldn't load usage"));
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
    return [...list].sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : (b[sort] as number) - (a[sort] as number));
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
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="bg-paper border border-line rounded-lg px-3 py-1.5 text-sm outline-none focus:border-rust">
                <option value="activeRate">Most active</option><option value="vivas">Most vivas</option><option value="chats">Most AI chats</option><option value="name">Name</option>
              </select>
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
