"use client";
// Shared pagination (20 per page). Two ways to use it:
//  1) Client lists (already loaded + filtered):
//       const { items, pager } = usePaged(shown);   → render items, then {pager}
//  2) Server lists: <Pager page={p} pages={meta.pages} total={meta.total} onPage={setP} />
//     with the API called as ?page=p&limit=20 (backend paginate() middleware).
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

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

export type PageMeta = { page: number; limit: number; total: number; pages: number; hasNext: boolean; hasPrev: boolean };

/**
 * Infinite-scroll trigger: renders an invisible sentinel; when it scrolls into view and more pages
 * exist, calls onMore(). Shows a spinner while loading and "All N loaded" at the end.
 */
export function LoadMore({ page, pages, total, loading, onMore }: { page: number; pages: number; total: number; loading: boolean; onMore: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const more = page < pages;
  useEffect(() => {
    const el = ref.current;
    if (!el || !more || loading) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) onMore(); }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, loading, onMore, page]);
  return (
    <div ref={ref} className="py-3 flex justify-center text-[11px] text-stone font-label">
      {loading ? <Loader2 size={16} className="animate-spin" /> : !more && total > PAGE_SIZE ? `All ${total} loaded` : null}
    </div>
  );
}

/** Append-mode list state for pages that fetch manually: rows grow as pages load; page 1 replaces. */
export function appendPage<T>(page: number, prev: T[] | null, next: T[]): T[] {
  if (page === 1 || !prev) return next;
  // de-dupe by id so re-fetching an already-loaded page (after an edit) updates rows instead of repeating them
  const key = (x: T) => { const o = x as Record<string, unknown>; return String(o._id ?? o.email ?? o.fileId ?? JSON.stringify(o)); };
  const fresh = new Map(next.map((x) => [key(x), x]));
  const merged = prev.map((x) => fresh.get(key(x)) ?? x);
  const seen = new Set(prev.map(key));
  return [...merged, ...next.filter((x) => !seen.has(key(x)))];
}

/**
 * Server-side paging with infinite scroll: calls load(page) → { items, pagination }.
 * Page 1 loads on mount / when deps change (e.g. search); scrolling to the bottom loads the next page
 * and appends. `pager` is the scroll sentinel to render under the list. reload() starts over at page 1.
 */
export function useServerPage<T, X = unknown>(
  load: (page: number) => Promise<{ items: T[]; pagination?: PageMeta; extra?: X }>,
  deps: unknown[],
) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<T[] | null>(null);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [extra, setExtra] = useState<X | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const depKey = JSON.stringify(deps);
  const [lastKey, setLastKey] = useState(depKey);
  if (lastKey !== depKey) { setLastKey(depKey); setPage(1); }

  useEffect(() => {
    let off = false;
    setLoading(true);
    load(page)
      .then((r) => {
        if (off) return;
        setItems((prev) => appendPage(page, prev, r.items));
        setMeta(r.pagination || null); setExtra(r.extra); setError(null);
      })
      .catch((e) => { if (!off) { setError(e); if (page === 1) setItems([]); } })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, depKey, tick]);

  const onMore = useCallback(() => setPage((p) => p + 1), []);
  return {
    items, meta, extra, error, page, loading, setPage,
    reload: () => { setPage(1); setTick((t) => t + 1); },
    pager: meta ? <LoadMore page={meta.page} pages={meta.pages} total={meta.total} loading={loading} onMore={onMore} /> : null,
  };
}
