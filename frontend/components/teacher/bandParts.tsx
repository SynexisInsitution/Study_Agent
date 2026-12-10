"use client";

import Link from "next/link";
import type { DonutPart } from "./charts";

export type Band = { band: string; lo?: number; hi?: number; count: number; students?: { email: string; name: string; avgScore: number }[] };
const COLORS = ["#4f46e5", "#71717a", "#a1a1aa", "#0f766e", "#09090b"];

/** Score-band donut parts: hover lists the students, click opens them in Students. */
export function bandParts(bands: Band[]): DonutPart[] {
  return bands.map((b, i) => ({
    label: `${b.band}%`,
    value: b.count,
    color: COLORS[i],
    href: b.lo != null ? `/teacher/students?band=${b.lo}-${b.hi}` : undefined,
    detail: b.students ? (
      <div>
        <p className="text-xs font-medium text-stone mb-1.5">{b.count} student{b.count === 1 ? "" : "s"} averaging {b.band}%</p>
        {b.students.length ? (
          <ul className="space-y-1">
            {b.students.map((s) => (
              <li key={s.email}>
                <Link href={`/teacher/students/${encodeURIComponent(s.email)}`} className="flex justify-between gap-2 rounded px-1 -mx-1 hover:bg-paper hover:text-rust">
                  <span className="truncate">{s.name}</span><span className="font-label text-xs">{s.avgScore}%</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-stone">Nobody in this range.</p>}
      </div>
    ) : undefined,
  }));
}
