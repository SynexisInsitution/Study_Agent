"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Users, Clock, User } from "lucide-react";
import api from "@/lib/axios/api";

type Teach = {
  classroomId: string;
  subjectId: string | null;
  subject: string | null;
  subjectCode: string;
  teacherId?: string | null;
  teacherName?: string | null;
  credits: number | null;
  hoursPerWeek: number | null;
  startDate: string | null;
  endDate: string | null;
};
type B = {
  _id: string;
  departmentId?: string | null;
  departmentName?: string | null;
  teaching: Teach[];
  name: string;
  code: string;
  year: string;
  isAdvisor: boolean;
  advisorId?: string | null;
  advisor: string | null;
  groups: { _id: string }[];
  studentCount: number;
  teachers: string[];
};
type Card = { key: string; href: string; role: "subject" | "advisor"; b: B; t?: Teach };

const fmt = (v: string | null) =>
  v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "?";

/**
 * Institution classes for this teacher.
 * Faculty Advisor roles render as full-width oversight banners;
 * assigned subjects render in a 2-column card grid.
 */
export default function AssignedBatches({ q = "", onCount }: { q?: string; onCount?: (n: number) => void }) {
  const router = useRouter();
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);

  useEffect(() => {
    api
      .get("/api/teacher/batches")
      .then((r) => setData(r.data))
      .catch(() => setData({ batches: [], institution: null }));
  }, []);

  const cards: Card[] = (data?.batches || []).flatMap((b) => [
    ...(b.isAdvisor ? [{ key: `${b._id}-fa`, href: `/teacher/batches/${b._id}`, role: "advisor" as const, b }] : []),
    ...(b.teaching || []).map((t) => ({
      key: t.classroomId,
      href: `/teacher/classrooms/${t.classroomId}`,
      role: "subject" as const,
      b,
      t,
    })),
  ]);

  useEffect(() => {
    if (data) onCount?.(data.institution ? cards.length : 0);
  }, [data, onCount, cards.length]);

  if (!data?.institution || !cards.length) return null;
  const s = q.toLowerCase();
  const list = cards.filter((c) => !s || `${c.b.name} ${c.t?.subject || ""} ${c.t?.subjectCode || ""}`.toLowerCase().includes(s));
  if (!list.length) return null;

  const inst = data.institution.name;
  const faList = list.filter((c) => c.role === "advisor");
  const courseList = list.filter((c) => c.role === "subject");

  return (
    <div className="space-y-6">
      {faList.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-char">Faculty Advisor</h2>
            <span className="text-xs text-stone">Whole-class oversight across all subjects</span>
          </div>
          <div className="space-y-3">
            {faList.map(({ key, href, b }) => (
              <Link
                key={key}
                href={href}
                className="group block rounded-2xl border border-rust/30 bg-rust/[0.06] hover:bg-rust/[0.09] hover:border-rust/50 p-5 transition-all"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-char text-paper-2 px-2.5 py-0.5 text-[11px] font-medium">
                        Faculty Advisor
                      </span>
                      {b.code && <span className="text-xs font-mono text-stone">{b.code}</span>}
                      {b.departmentName && <span className="text-xs text-stone">· {b.departmentName}</span>}
                    </div>
                    <p className="text-lg font-semibold tracking-tight text-char">
                      {b.name} — You are Faculty Advisor
                    </p>
                    <p className="text-xs text-stone">
                      {b.groups.length} {b.groups.length === 1 ? "group" : "groups"} · {b.studentCount}{" "}
                      {b.studentCount === 1 ? "student" : "students"} · {b.teachers.length}{" "}
                      {b.teachers.length === 1 ? "teacher" : "teachers"}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-2 rounded-xl bg-char text-paper-2 px-4 py-2.5 text-xs font-medium shrink-0 group-hover:opacity-90 transition-opacity">
                    Open whole-class view <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {courseList.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-char">My subjects</h2>
            <p className="text-xs text-stone mt-0.5">Subject classrooms assigned to you in {inst}</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {courseList.map(({ key, href, b, t }) => {
              const title = [b.name, [t?.subjectCode, t?.subject].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
              const schedule =
                t?.startDate || t?.endDate
                  ? `${fmt(t.startDate)} – ${fmt(t.endDate)}`
                  : b.advisor
                    ? `Advisor: ${b.advisor}`
                    : inst;
              return (
                <Link
                  key={key}
                  href={href}
                  className="group card p-5 flex flex-col justify-between hover:-translate-y-0.5 transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone">
                        {(b.departmentName || b.code) && (
                          <span className="rounded-md bg-line/60 px-2 py-0.5 font-medium text-char">
                            {b.departmentName || b.code}
                          </span>
                        )}
                        {t?.credits != null && <span>{t.credits} credits</span>}
                        {t?.hoursPerWeek != null && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} /> {t.hoursPerWeek} h/wk
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-[15px] text-char truncate mt-2 group-hover:text-rust transition-colors">
                        {title}
                      </p>
                      <p className="text-xs text-stone mt-1 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} /> {b.studentCount} {b.studentCount === 1 ? "student" : "students"}
                        </span>
                        {b.year && <span>· {b.year}</span>}
                      </p>
                    </div>
                    <div className="w-11 h-11 rounded-full border-2 border-rust/30 bg-rust/[0.06] flex items-center justify-center shrink-0 text-rust group-hover:bg-rust group-hover:text-paper-2 transition-colors">
                      <ArrowRight size={15} />
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-line flex items-center justify-between gap-2 text-xs">
                    <span className="text-stone truncate inline-flex items-center gap-1.5">
                      {t?.teacherName ? (
                        <>
                          <User size={12} className="text-rust shrink-0" />
                          {t.teacherId ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                router.push(`/teacher/teachers/${t.teacherId}`);
                              }}
                              className="hover:text-rust hover:underline truncate cursor-pointer"
                            >
                              {t.teacherName}
                            </button>
                          ) : (
                            <span className="truncate">{t.teacherName}</span>
                          )}
                        </>
                      ) : (
                        schedule
                      )}
                    </span>
                    <span className="font-medium text-char group-hover:text-rust shrink-0">Open</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
