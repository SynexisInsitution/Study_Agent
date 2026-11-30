"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * useState that mirrors itself into the URL query (?key=value), so tabs and filters
 * survive refresh, back/forward and shared links. The default value is kept out of the URL.
 */
export function useUrlState<T extends string>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const read = () => setValue(((new URLSearchParams(window.location.search).get(key) as T) || initial));
    const t = setTimeout(read, 0); // after hydration
    window.addEventListener("popstate", read);
    return () => { clearTimeout(t); window.removeEventListener("popstate", read); };
  }, [key, initial]);

  const set = useCallback((next: T) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next === initial) url.searchParams.delete(key);
    else url.searchParams.set(key, next);
    if (url.href !== window.location.href) window.history.pushState(window.history.state, "", url);
  }, [key, initial]);

  return [value, set] as const;
}
