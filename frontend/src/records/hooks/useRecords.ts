"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchRecords, type PageMeta, type RecordsStats } from "../services";
import type { FileRecord } from "../types";

export function useRecords() {
  const [records, setRecords] = useState<FileRecord[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [serverStats, setServerStats] = useState<RecordsStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (page === 1) setIsLoading(true); // later pages append under the list (infinite scroll)
    setError("");
    try {
      const { records: recs, pagination, stats: st } = await fetchRecords(page);
      setRecords((prev) => (page === 1 ? recs : [...prev.filter((x) => !recs.some((r) => r.fileId === x.fileId)), ...recs]));
      setMeta(pagination);
      setServerStats(st);
      // Auto-expand files that already have score data.
      setExpandedFiles((prev) => new Set([...(page === 1 ? [] : prev), ...recs.filter((r) => r.attemptedTopics > 0).map((r) => r.fileId)]));
    } catch {
      setError("Could not load records.");
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
    const onScores = () => load();
    window.addEventListener("scoresUpdated", onScores);
    return () => window.removeEventListener("scoresUpdated", onScores);
  }, [load]);

  const toggleExpand = useCallback((fileId: string) => {
    setExpandedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  }, []);

  const localStats = useMemo(() => {
    const totalAttempted = records.reduce((s, r) => s + r.attemptedTopics, 0);
    const totalTopics = records.reduce((s, r) => s + r.totalTopics, 0);
    const scored = records.filter((r) => r.overallScore !== null);
    const avgScore = scored.length
      ? scored.reduce((s, r) => s + (r.overallScore || 0), 0) / scored.length
      : null;
    return { totalAttempted, totalTopics, avgScore };
  }, [records]);

  const stats = serverStats || localStats;
  return { records, isLoading, error, expandedFiles, toggleExpand, stats, reload: load, page, setPage, meta };
}
