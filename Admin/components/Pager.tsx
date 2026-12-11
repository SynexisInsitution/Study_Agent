"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 20;

export function Pager({
  page,
  pages,
  total,
  perPage = PAGE_SIZE,
  onPage,
  className = "",
}: {
  page: number;
  pages: number;
  total: number;
  perPage?: number;
  onPage: (p: number) => void;
  className?: string;
}) {
  if (pages <= 1) return null;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === pages || Math.abs(n - page) <= 1,
  );
  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-line text-xs text-stone ${className}`}
    >
      <span className="font-label tabular-nums">
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className="p-1.5 rounded-lg border border-line hover:border-brand hover:text-brand disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        {nums.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-1">…</span>}
            <button
              type="button"
              onClick={() => onPage(n)}
              aria-current={n === page ? "page" : undefined}
              className={`min-w-7 px-2.5 py-1 rounded-lg font-label cursor-pointer transition-colors ${
                n === page
                  ? "bg-brand text-white font-medium"
                  : "border border-line hover:border-brand hover:text-brand"
              }`}
            >
              {n}
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          aria-label="Next page"
          className="p-1.5 rounded-lg border border-line hover:border-brand hover:text-brand disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </nav>
  );
}

export function usePaged<T>(list: T[] | null | undefined, perPage = PAGE_SIZE) {
  const all = list || [];
  const [state, setState] = useState({ page: 1, len: -1 });
  const page = state.len === all.length ? state.page : 1;
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const p = Math.min(page, pages);
  const setPage = (n: number) =>
    setState({ page: Math.max(1, Math.min(n, pages)), len: all.length });
  const offset = (p - 1) * perPage;
  return {
    items: all.slice(offset, offset + perPage),
    offset,
    page: p,
    pages,
    total: all.length,
    setPage,
    pager: (
      <Pager
        page={p}
        pages={pages}
        total={all.length}
        perPage={perPage}
        onPage={setPage}
      />
    ),
  };
}
