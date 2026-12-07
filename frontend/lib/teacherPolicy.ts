"use client";

import { useEffect, useState } from "react";
import api from "@/lib/axios/api";

/**
 * What the signed-in teacher may do. Independent teachers can do everything;
 * teachers under an institution follow the teacher role set in the Admin panel.
 * The backend enforces the same rules — this only hides actions that would fail.
 */
export type TeacherPermission =
  | "classrooms.create" | "classrooms.delete" | "groups.manage" | "classrooms.direct" | "students.external";

export type TeacherPolicy = {
  independent: boolean;
  institution: { _id: string; name: string } | null;
  role: { _id: string; name: string } | null;
  permissions: TeacherPermission[] | null;
  branding: { appName?: string; logoUrl?: string; primaryColor?: string; accentColor?: string; hidePoweredBy?: boolean } | null;
  isHod?: boolean;
  hodDepartments?: { _id: string; name: string; code: string; durationYears: number }[];
};

const OPEN: TeacherPolicy = { independent: true, institution: null, role: null, permissions: null, branding: null, isHod: false, hodDepartments: [] };
let cached: Promise<TeacherPolicy> | null = null;

export const loadTeacherPolicy = () =>
  (cached ??= api.get("/api/teacher/policy").then((r) => r.data as TeacherPolicy).catch(() => { cached = null; return OPEN; }));

/** Call after sign-out / account switch. */
export const resetTeacherPolicy = () => { cached = null; };

export function useTeacherPolicy() {
  const [policy, setPolicy] = useState<TeacherPolicy | null>(null);
  useEffect(() => { let live = true; loadTeacherPolicy().then((p) => live && setPolicy(p)); return () => { live = false; }; }, []);
  const p = policy || OPEN;
  // While loading, allow (avoids buttons flickering away for independent teachers)
  const can = (perm: TeacherPermission) => p.independent || !!p.permissions?.includes(perm);
  return { ...p, loading: !policy, can };
}
