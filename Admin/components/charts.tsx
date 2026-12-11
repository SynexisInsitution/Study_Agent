"use client";

// Lightweight SVG charts in the Synexis palette. No chart library needed.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/** Tracks the rendered width of a container so charts draw at 1:1 scale. */
function useWidth(initial = 320) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function EmptyChart({ height, label = "No data yet" }: { height: number; label?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-paper/50 flex flex-col items-center justify-center text-center gap-1 cursor-pointer" style={{ height }}>
      <svg width="44" height="24" viewBox="0 0 44 24" fill="none" aria-hidden className="text-line">
        <path d="M2 20 L12 12 L20 16 L30 6 L42 10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p className="text-sm text-stone">{label}</p>
      <p className="text-[11px] text-stone/80">Appears after students complete vivas</p>
    </div>
  );
}

export const PALETTE = ["#4f46e5", "#0f766e", "#09090b", "#6b5ca5", "#71717a", "#0284c7"];

type Series = { name: string; values: (number | null)[]; color?: string };

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((s) => (
        <span key={s.name} className="flex items-center gap-1.5 text-xs text-stone">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />{s.name}
        </span>
      ))}
    </div>
  );
}

/** Multi-series line chart, y in 0..yMax. */
export function LineChart({ labels, series, yMax = 100, height = 220, suffix = "%" }: {
  labels: string[]; series: Series[]; yMax?: number; height?: number; suffix?: string;
}) {
  const [box, W] = useWidth();
  const H = height, L = 34, R = 14, T = 10, B = 26;
  const n = labels.length;
  const x = (i: number) => L + (n <= 1 ? 0 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (1 - v / yMax) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * yMax));
  const hasData = series.some((s) => s.values.filter((v) => v != null).length > 0);
  const colored = series.map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 70))));
  if (!hasData) return <div ref={box}><EmptyChart height={height} /></div>;
  return (
    <div ref={box} className="space-y-2 w-full min-w-0">
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full cursor-pointer" role="img" aria-label="Line chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
            <text x={L - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-stone)" className="font-label">{t}</text>
          </g>
        ))}
        {labels.map((lb, i) => ((i % every === 0 && n - 1 - i >= every / 2) || i === n - 1) && (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === n - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize="10" fill="var(--color-stone)" className="font-label">{lb}</text>
        ))}
        {colored.map((s) => {
          const pts = s.values.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
          if (!pts.length) return null;
          const d = pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
          const area = `${d} L${x(pts[pts.length - 1][0])},${y(0)} L${x(pts[0][0])},${y(0)} Z`;
          return (
            <g key={s.name}>
              {colored.length === 1 && <path d={area} fill={s.color} opacity="0.08" />}
              <path d={d} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {pts.map(([i, v]) => (
                <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="var(--color-paper-2)" stroke={s.color} strokeWidth="2">
                  <title>{`${s.name} · ${labels[i]}: ${v}${suffix}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      {colored.length > 1 && <Legend items={colored.map((s) => ({ name: s.name, color: s.color! }))} />}
    </div>
  );
}

/** Stacked vertical bars. */
export function BarChart({ labels, series, height = 200 }: { labels: string[]; series: Series[]; height?: number }) {
  const [box, W] = useWidth();
  const H = height, L = 28, R = 8, T = 10, B = 26;
  const n = labels.length;
  const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
  const max = Math.max(1, ...totals);
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const bw = Math.min(28, ((W - L - R) / n) * 0.62);
  const x = (i: number) => L + (i + 0.5) * ((W - L - R) / n);
  const h = (v: number) => (v / niceMax) * (H - T - B);
  const colored = series.map((s, i) => ({ ...s, color: s.color || PALETTE[i % PALETTE.length] }));
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 70))));
  return (
    <div ref={box} className="space-y-2 w-full min-w-0">
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full cursor-pointer" role="img" aria-label="Bar chart">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={H - B - t * (H - T - B)} y2={H - B - t * (H - T - B)} stroke="var(--color-line)" />
            <text x={L - 6} y={H - B - t * (H - T - B) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-stone)" className="font-label">{Math.round(t * niceMax)}</text>
          </g>
        ))}
        {labels.map((lb, i) => {
          let acc = 0;
          return (
            <g key={i}>
              {colored.map((s) => {
                const v = s.values[i] || 0;
                const y0 = H - B - h(acc) - h(v);
                acc += v;
                return v ? <rect key={s.name} x={x(i) - bw / 2} y={y0} width={bw} height={h(v)} rx="3" fill={s.color}><title>{`${lb} · ${s.name}: ${v}`}</title></rect> : null;
              })}
              {(i % every === 0 || i === n - 1) && (
                <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--color-stone)" className="font-label">{lb}</text>
              )}
            </g>
          );
        })}
      </svg>
      <Legend items={colored.map((s) => ({ name: s.name, color: s.color! }))} />
    </div>
  );
}

/** Donut with a centre label. */
export type DonutPart = { label: string; value: number; color: string; href?: string; detail?: React.ReactNode };
export function Donut({ parts, center, sub, size = 128 }: { parts: DonutPart[]; center: React.ReactNode; sub?: string; size?: number }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = 42, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 cursor-pointer">
      <div className="relative shrink-0 cursor-pointer" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 cursor-pointer">
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-line)" strokeWidth="11" />
          {total > 0 && parts.map((p) => {
            const len = (p.value / total) * c;
            const el = <circle key={p.label} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="11" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off}><title>{`${p.label}: ${p.value}`}</title></circle>;
            off += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-label font-bold text-2xl leading-none">{center}</span>
          {sub && <span className="text-[10px] text-stone mt-1 uppercase tracking-wider font-label">{sub}</span>}
        </div>
      </div>
      <ul className="space-y-1.5 text-sm min-w-[130px] flex-1">
        {parts.map((p) => {
          const row = (
            <>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} />
              <span className="text-stone whitespace-nowrap group-hover:text-char">{p.label}</span>
              <span className="font-label ml-auto pl-2 tabular-nums shrink-0">{p.value}</span>
            </>
          );
          return (
            <li key={p.label} className="relative group">
              {p.href
                ? <Link href={p.href} className="flex items-center gap-2 rounded-md px-1.5 py-0.5 -mx-1.5 hover:bg-paper cursor-pointer">{row}</Link>
                : <span className={`flex items-center gap-2 ${p.detail ? "cursor-pointer" : ""}`}>{row}</span>}
              {p.detail && (
                <div role="tooltip" className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition absolute right-0 top-full mt-1 z-50 w-64 max-h-64 overflow-y-auto card popover-solid p-3 shadow-[0_18px_40px_rgba(28,26,23,0.18)] text-sm">
                  {p.detail}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** GitHub-style activity calendar (columns = weeks). */
export function CalendarHeatmap({ days }: { days: { date: string; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const weeks: { date: string; count: number }[][] = [];
  days.forEach((d, i) => { (weeks[Math.floor(i / 7)] ||= []).push(d); });
  const shade = (c: number) => c === 0 ? "var(--color-line)" : `color-mix(in srgb, var(--color-rust) ${25 + Math.round((c / max) * 75)}%, var(--color-paper-2))`;
  return (
    <div className="flex gap-[3px] overflow-x-auto">
      {weeks.map((w, i) => (
        <div key={i} className="flex flex-col gap-[3px]">
          {w.map((d) => <span key={d.date} className="w-3.5 h-3.5 rounded-[3px] cursor-pointer" style={{ background: shade(d.count) }} title={`${d.date}: ${d.count} actions`} />)}
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars: student vs class average per item. */
export function CompareBars({ rows }: { rows: { label: string; sub?: string; value: number | null; compare: number | null }[] }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="truncate">{r.label}{r.sub && <span className="text-stone text-xs"> · {r.sub}</span>}</span>
            <span className="font-label shrink-0">
              <span className={r.value != null && r.value < 50 ? "text-rust" : ""}>{r.value ?? "—"}%</span>
              {r.compare != null && <span className="text-stone text-xs"> / class {r.compare}%</span>}
            </span>
          </div>
          <div className="relative h-2 mt-1.5 rounded-full bg-line">
            <div className="absolute inset-y-0 left-0 rounded-full bg-rust" style={{ width: `${r.value ?? 0}%` }} />
            {r.compare != null && <div className="absolute -top-1 -bottom-1 w-0.5 bg-char" style={{ left: `${r.compare}%` }} title={`Class average ${r.compare}%`} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
