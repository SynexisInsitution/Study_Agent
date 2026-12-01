// API calls for the records feature module.

import { API_URL } from "../constants";
import type { FileRecord } from "../types";

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("authToken") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type RecordsStats = { totalAttempted: number; totalTopics: number; avgScore: number | null };
export type PageMeta = { page: number; limit: number; total: number; pages: number };

/** Server-side: GET /api/records?page&limit=20 → one page + stats over all records. */
export async function fetchRecords(page = 1): Promise<{ records: FileRecord[]; pagination: PageMeta | null; stats: RecordsStats | null }> {
  const res = await fetch(`${API_URL}/api/records?page=${page}&limit=20`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load records");
  const data = await res.json();
  return data?.success ? { records: data.records as FileRecord[], pagination: data.pagination || null, stats: data.stats || null } : { records: [], pagination: null, stats: null };
}
