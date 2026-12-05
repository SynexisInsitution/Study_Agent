"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";

export type SubItem = { href: string; label: string; icon?: LucideIcon; count?: number | null; hint?: string; exact?: boolean };
export type SubGroup = { title?: string; items: SubItem[] };

/**
 * Secondary sidebar for a section (Students, Batches) — same rail + panel idea as the teacher app.
 * On small screens it becomes a horizontal tab strip above the content.
 */
export default function SubNav({ title, action, groups, children }: { title: string; action?: React.ReactNode; groups: SubGroup[]; children: React.ReactNode }) {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const isActive = (it: SubItem) => {
    const [p, q] = it.href.split("?");
    if (q) return path === p && qs.includes(q);
    return it.exact ? path === p : path === p || path.startsWith(p + "/");
  };
  const all = groups.flatMap((g) => g.items);

  return (
    <div className="flex flex-col md:flex-row gap-6 md:gap-8 -mx-4 sm:mx-0">
      {/* Mobile tabs */}
      <div className="md:hidden flex gap-1 overflow-x-auto px-4 border-b border-line">
        {all.map((it) => (
          <Link key={it.href} href={it.href}
            className={`shrink-0 px-3 py-2.5 text-sm border-b-2 -mb-px ${isActive(it) ? "border-brand text-char font-medium" : "border-transparent text-stone"}`}>
            {it.label}
          </Link>
        ))}
      </div>

      <aside className="hidden md:block w-56 shrink-0">
        <div className="sticky top-8">
          <div className="flex items-center justify-between mb-3 px-1">
            <p className="text-xs font-semibold text-stone uppercase tracking-[0.15em]">{title}</p>
            {action}
          </div>
          <nav className="space-y-5 max-h-[calc(100dvh-8rem)] overflow-y-auto pr-1">
            {groups.map((g, i) => (
              <div key={g.title || i}>
                {g.title && <p className="px-3 mb-1 text-[11px] font-medium text-stone/80 uppercase tracking-wide">{g.title}</p>}
                <div className="space-y-0.5">
                  {g.items.map((it) => {
                    const on = isActive(it);
                    return (
                      <Link key={it.href} href={it.href} title={it.hint}
                        className={`flex items-center gap-2.5 px-3 py-2 text-sm border-l-2 transition ${on ? "border-brand bg-brand/5 text-brand font-medium" : "border-transparent text-stone hover:text-char hover:bg-paper-2"}`}>
                        {it.icon && <it.icon className="size-4 shrink-0" />}
                        <span className="flex-1 truncate">{it.label}</span>
                        {it.count != null && it.count > 0 && <span className={`text-xs tabular-nums ${on ? "" : "text-stone"}`}>{it.count}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>
      </aside>

      <div className="flex-1 min-w-0 px-4 sm:px-0">{children}</div>
    </div>
  );
}
