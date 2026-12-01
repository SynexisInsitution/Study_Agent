"use client";
// Shared pagination (20 per page). Two ways to use it:
//  1) Client lists (already loaded + filtered):
//       const { items, pager } = usePaged(shown);   → render items, then {pager}
//  2) Server lists: <Pager page={p} pages={meta.pages} total={meta.total} onPage={setP} />
//     with the API called as ?page=p&limit=20 (backend paginate() middleware).
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 20;

export function Pager({ page, pages, total, perPage = PAGE_SIZE, onPage, className = "" }: {
  page: number; pages: number; total: number; perPage?: number; onPage: (p: number) => void; className?: string;
}) {
  if (pages <= 1) return null;
  const from = (page - 1) * perPage + 1, to = Math.min(total, page * perPage);
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav aria-label="Pagination" className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-stone ${className}`}>
      <span className="font-label">{from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page"
          className="p-1.5 rounded border border-line hover:border-rust hover:text-rust disabled:opacity-30 disabled:cursor-default cursor-pointer"><ChevronLeft size={13} /></button>
        {nums.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-1">…</span>}
            <button onClick={() => onPage(n)} aria-current={n === page ? "page" : undefined}
              className={`min-w-7 px-2 py-1 rounded font-label cursor-pointer ${n === page ? "bg-rust text-paper-2" : "border border-line hover:border-rust hover:text-rust"}`}>{n}</button>
          </span>
        ))}
        <button onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page"
          className="p-1.5 rounded border border-line hover:border-rust hover:text-rust disabled:opacity-30 disabled:cursor-default cursor-pointer"><ChevronRight size={13} /></button>
      </div>
    </nav>
  );
}

type PageState = { page: number; len: number };

/** Call at the top of the component (before any early return). */
export function usePageState() {
  return useState<PageState>({ page: 1, len: -1 });
}

/** Pure: slice an already-filtered list with state from usePageState(). Resets to page 1 when the list size changes. */
export function pageList<T>(list: T[] | null | undefined, [state, setState]: [PageState, (s: PageState) => void], perPage = PAGE_SIZE) {
  const all = list || [];
  const page = state.len === all.length ? state.page : 1;
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const p = Math.min(page, pages);
  const setPage = (n: number) => setState({ page: Math.max(1, Math.min(n, pages)), len: all.length });
  return {
    items: all.slice((p - 1) * perPage, p * perPage),
    page: p, pages, setPage,
    pager: <Pager page={p} pages={pages} total={all.length} perPage={perPage} onPage={setPage} />,
  };
}

/** Client-side paging over an already-filtered list (only when there is no early return before it). */
export function usePaged<T>(list: T[] | null | undefined, perPage = PAGE_SIZE) {
  const st = usePageState();
  return pageList(list, st, perPage);
}
