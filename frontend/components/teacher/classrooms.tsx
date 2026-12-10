"use client";

// Classroom data + shared UI for teacher pages.
// Backed by the existing StudentGroup API (/api/groups) until a Classroom model lands.

import Link from "next/link";
import api from "@/lib/axios/api";

export type Member = { name: string; email: string };
export type ClassroomSummary = { _id: string; name: string; description?: string; memberCount: number; updatedAt?: string; createdAt?: string; archived?: boolean; archivedAt?: string | null; kind?: "classroom" | "group"; linkedGroups?: string[]; docs?: { _id: string; fileName: string }[];
  /** round pipeline: set when this class is part of one */
  pipelineId?: string | null; round?: number; totalRounds?: number;
  parent?: { _id: string; name: string; round: number } | null;
  /** later rounds formed from this class (hidden from the list, shown as badges) */
  nextRounds?: { _id: string; name: string; round: number; students: number }[] };
export type Classroom = { _id: string; name: string; description?: string; members: Member[]; updatedAt?: string; createdAt?: string; archived?: boolean; archivedAt?: string | null; kind?: "classroom" | "group"; linkedGroups?: string[]; batchId?: string | null };
export type Doc = { _id: string; fileName: string; assignedTo?: string[]; uploadedAt?: string };

export const CLASSROOMS_CHANGED = "synexis:classrooms-changed";
export const notifyClassroomsChanged = () => window.dispatchEvent(new Event(CLASSROOMS_CHANGED));

export const errMsg = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export const classroomApi = {
  /** One page from the server: ?page=N&limit=20&q=search (DB-level paging) */
  page: async (page: number, opts: { archived?: boolean; q?: string; kind?: "group" } = {}) => {
    const { data } = await api.get("/api/groups", { params: { page, limit: 20, ...(opts.archived ? { archived: "true" } : {}), ...(opts.q ? { q: opts.q } : {}), ...(opts.kind ? { kind: opts.kind } : {}) } });
    return { items: data.groups as ClassroomSummary[], pagination: data.pagination, extra: data.totals as { classrooms: number; students: number } };
  },
  list: async (archived = false) => (await api.get("/api/groups", { params: archived ? { archived: "true" } : {} })).data.groups as ClassroomSummary[],
  get: async (id: string) => (await api.get(`/api/groups/${id}`)).data.group as Classroom,
  create: async (body: { name: string; description?: string; members: Member[]; departmentId?: string }) =>
    (await api.post("/api/groups", body)).data.group as Classroom,
  setArchived: async (id: string, archived: boolean) => (await api.patch(`/api/groups/${id}`, { archived })).data.group as Classroom,
  update: async (id: string, body: Partial<{ name: string; description: string; members: Member[] }>) =>
    (await api.patch(`/api/groups/${id}`, body)).data.group as Classroom,
  remove: async (id: string) => api.delete(`/api/groups/${id}`),
  docs: async () => (await api.get("/api/files")).data.files as Doc[],
  // Groups: reusable named student lists that can be linked into classrooms
  groups: async () => (await api.get("/api/groups", { params: { kind: "group" } })).data.groups as ClassroomSummary[],
  createGroup: async (body: { name: string; description?: string; members: Member[] }) =>
    (await api.post("/api/groups", { ...body, kind: "group" })).data.group as Classroom,
  link: async (classId: string, groupIds: string[]) => (await api.post(`/api/groups/${classId}/link`, { groupIds })).data as { added: number; group: Classroom },
  unlink: async (classId: string, groupId: string, removeMembers: boolean) =>
    (await api.delete(`/api/groups/${classId}/link/${groupId}`, { params: removeMembers ? { removeMembers: "1" } : {} })).data.group as Classroom,
  linksOf: async (groupId: string) => (await api.get(`/api/groups/${groupId}/links`)).data.classrooms as { _id: string; name: string; archived: boolean }[],
};

/** "a@x.com, B Name <b@y.com>\nc@z.com" → members */
export function parseMembers(text: string): { members: Member[]; invalid: string[] } {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const members: Member[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^(.*?)\s*<([^>]+)>$/);
    const email = (m ? m[2] : raw).trim().toLowerCase();
    const name = m ? m[1].trim() : "";
    if (re.test(email)) members.push({ name, email });
    else invalid.push(raw);
  }
  return { members, invalid };
}

// ─── Shared UI ─────────────────────────────────────────────────────────────
export function PageHeader({ crumbs, title, sub, actions }: {
  crumbs: { label: string; href?: string }[]; title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="font-label text-xs uppercase tracking-[0.18em] text-stone flex flex-wrap gap-2">
          {crumbs.map((c, i) => (
            <span key={i} className="flex gap-2">
              {i > 0 && <span>/</span>}
              {c.href ? <Link href={c.href} className="hover:text-rust">{c.label}</Link> : <span className="text-rust">{c.label}</span>}
            </span>
          ))}
        </nav>
        <h1 className="font-sans font-semibold text-2xl sm:text-[26px] tracking-tight text-char mt-1.5 truncate">{title}</h1>
        {sub && <p className="text-sm text-stone mt-1">{sub}</p>}
      </div>
      {actions && <div className="flex gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

export const btn = {
  primary: "rounded-xl inline-flex items-center gap-2 bg-rust text-paper-2 px-4 py-2 text-sm font-medium hover:bg-rust-dark transition-all disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed active:scale-[0.985]",
  ghost: "rounded-xl inline-flex items-center gap-2 border border-line bg-paper-2 text-char px-4 py-2 text-sm font-medium hover:border-char/30 transition-all cursor-pointer disabled:opacity-40 active:scale-[0.985]",
  danger: "font-label rounded-lg inline-flex items-center gap-2 border border-rust/50 text-rust px-4 py-2.5 text-sm hover:bg-rust hover:text-paper-2 transition-colors cursor-pointer disabled:opacity-40",
};

export const input = "w-full bg-paper border border-line rounded-lg px-3 py-2.5 text-sm outline-none focus:border-rust";

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-stone">{label}</p>
      <p className="font-label font-bold text-[28px] leading-none mt-2">{value}</p>
      {hint && <p className="text-xs text-stone mt-1">{hint}</p>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-paper-2 p-10 text-center">
      <p className="font-label font-semibold">{title}</p>
      {children && <div className="text-sm text-stone mt-2">{children}</div>}
    </div>
  );
}

export const initials = (m: Member) => (m.name || m.email).trim()[0]?.toUpperCase() || "?";
