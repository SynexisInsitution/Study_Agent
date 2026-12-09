"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { errMsg } from "./api";

export type Permission =
  | "dashboard.view" | "departments.view" | "departments.manage"
  | "students.view" | "students.manage" | "teachers.view" | "teachers.manage" | "teachers.invite" // Suggested by Claude
  | "batches.view" | "batches.manage" | "roles.manage" | "branding.manage" | "email.manage"
  | "integrations.manage" | "chat.use";

export type Branding = {
  appName: string; logoUrl: string; faviconUrl: string; primaryColor: string; accentColor: string;
  supportEmail: string; customDomain: string; hidePoweredBy: boolean;
};

export type Me = {
  user: { _id: string; name: string; email: string; profilePicture?: string };
  institution: { _id: string; name: string };
  role: { _id: string; key: string; name: string };
  permissions: Permission[];
  branding: Branding | null;
};

export type Department = {
  _id: string;
  name: string;
  code: string;
  durationYears: number;
  hodId?: string | null;
  hodName?: string | null;
  description: string;
  studentCount: number;
  batchCount: number;
  classCount: number;
  teacherCount: number;
  updatedAt: string;
};

export type Teacher = {
  userId: string; name: string; email: string; joinedAt: string;
  departmentId: string | null; departmentName: string | null;
  batches: { _id: string; name: string }[]; advises: { _id: string; name: string }[];
};

export type Student = { name: string; email: string };

export type Subject = { _id?: string; teacherId: string; subject: string; subjectCode: string; credits: number | null; hoursPerWeek: number | null; startDate: string | null; endDate: string | null };

export type Batch = {
  _id: string; name: string; code: string; year: string; description: string;
  departmentId: string | null; departmentName: string | null;
  teacherIds: string[]; advisorId: string | null; groupIds: string[]; archived: boolean; updatedAt: string;
  subjects?: Subject[];
  groups: { _id: string; name: string; members: number }[]; studentCount: number;
};

export type Group = {
  _id: string; name: string; description: string; members: Student[]; updatedAt: string;
  departmentId: string | null; departmentName: string | null; year: number | null;
  batches: { _id: string; name: string }[];
};

export type DirStudent = {
  _id: string; name: string; email: string; rollNo: string; createdAt: string;
  departmentId: string | null; departmentName: string | null; year: number | null;
  status: "invited" | "active"; source: "admin" | "join_request"; invitedAt: string; joinedAt: string | null;
  groups: { _id: string; name: string }[]; batches: { _id: string; name: string }[];
  avgScore?: number | null; vivas?: number; chats?: number; lastActive?: string | null;
  health?: "on_track" | "struggling" | "needs_help" | "inactive" | "never_active" | "not_tested";
};

type Ctx = { me: Me; can: (p: Permission) => boolean; refresh: () => Promise<void> };
const AdminCtx = createContext<Ctx | null>(null);

export function AdminProvider({ me, refresh, children }: { me: Me; refresh: () => Promise<void>; children: React.ReactNode }) {
  const can = useCallback((p: Permission) => me.permissions.includes(p), [me]);
  return <AdminCtx.Provider value={{ me, can, refresh }}>{children}</AdminCtx.Provider>;
}

export const useAdmin = () => {
  const c = useContext(AdminCtx);
  if (!c) throw new Error("useAdmin outside AdminProvider");
  return c;
};

/** Tiny GET hook: { data, error, loading, reload }. */
export function useGet<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);

  const reload = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      const { data } = await api.get<T>(url);
      setData(data);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Teachers list shared by several pages (batches, students). */
export function useTeachers() {
  const { data, reload } = useGet<{ teachers: Teacher[] }>("/api/admin/teachers");
  const teachers = data?.teachers || [];
  const nameOf = (id: string | null) => teachers.find((t) => t.userId === id)?.name || teachers.find((t) => t.userId === id)?.email || "—";
  return { teachers, nameOf, reload };
}

/** Departments list shared by several pages (students, teachers, batches, classes). */
export function useDepartments() {
  const { data, reload } = useGet<{ departments: Department[] }>("/api/admin/departments");
  const departments = data?.departments || [];
  const deptNameOf = (id: string | null | undefined) => departments.find((d) => d._id === id)?.name || "—";
  return { departments, deptNameOf, reload };
}

/** Fired after a batch is created/renamed/deleted so the batch side list refreshes. */
export const BATCHES_CHANGED = "admin:batches-changed";
export const DEPARTMENTS_CHANGED = "admin:departments-changed";
