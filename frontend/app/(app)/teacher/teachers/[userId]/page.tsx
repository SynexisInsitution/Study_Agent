"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Building2, Clock, Mail, ShieldCheck, Star } from "lucide-react";
import api from "@/lib/axios/api";
import { PageHeader, Empty } from "@/components/teacher/classrooms";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

type SubjectRow = {
  _id: string;
  subject: string;
  subjectCode: string;
  credits: number | null;
  hoursPerWeek: number | null;
  startDate: string | null;
  endDate: string | null;
  batchId: string;
  batchName: string;
  batchCode: string;
};

type AdvisingRow = {
  _id: string;
  name: string;
  code: string;
  year: string;
};

type ProfileData = {
  institution: { _id: string; name: string };
  teacher: {
    userId: string;
    name: string;
    email: string;
    profilePicture: string | null;
    joinedAt: string | null;
    roleName: string;
  };
  subjects: SubjectRow[];
  advising: AdvisingRow[];
};

const fmtDate = (v: string | null) =>
  v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

export default function TeacherProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/api/teacher/teachers/${encodeURIComponent(userId)}/profile`)
      .then((r) => setData(r.data))
      .catch((e) => setError(e?.response?.data?.message || "Teacher profile not found"));
  }, [userId]);

  if (error) {
    return (
      <div className="p-6">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-sm text-stone hover:text-char mb-4 cursor-pointer"
        >
          <ArrowLeft size={15} /> Back
        </button>
        <p role="alert" className="rounded-xl border border-rust/40 text-rust px-4 py-3 text-sm">
          {error}
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="w-full px-5 lg:px-8 py-6 space-y-6 animate-pulse" aria-label="Loading teacher profile">
        <div className="space-y-2">
          <div className="h-3 w-44 rounded bg-line/70" />
          <div className="h-8 w-56 rounded-lg bg-line" />
          <div className="h-3 w-36 rounded bg-line/60" />
        </div>
        <div className="card p-6 flex items-center gap-4">
          <div className="size-16 rounded-2xl bg-line shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="h-5 w-48 rounded bg-line" />
            <div className="h-3 w-72 max-w-full rounded bg-line/60" />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card p-5 space-y-3">
              <div className="h-5 w-40 rounded bg-line" />
              <div className="h-3 w-28 rounded bg-line/60" />
              <div className="h-3 w-36 rounded bg-line/50" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const { teacher: t, institution, subjects, advising } = data;
  const displayName = t.name || t.email || "Teacher";

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader
        crumbs={[
          { label: "Teacher", href: "/teacher" },
          { label: "Classrooms", href: "/teacher/classrooms" },
          { label: displayName },
        ]}
        title={displayName}
        sub={`${t.roleName} · ${institution.name}`}
      />

      {/* Profile Header Card */}
      <SpotlightCard variant="surface" className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          {t.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={t.profilePicture}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="size-16 rounded-2xl object-cover border border-line shrink-0"
            />
          ) : (
            <span className="size-16 rounded-2xl bg-rust/12 text-rust text-xl font-semibold grid place-items-center shrink-0">
              {displayName[0].toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-sans text-xl font-semibold text-char">{displayName}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium">
                <ShieldCheck size={12} /> {t.roleName}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-2 text-sm text-stone">
              {t.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={14} /> {t.email}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Building2 size={14} /> {institution.name}
              </span>
              {t.joinedAt && <span>Joined {fmtDate(t.joinedAt)}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs text-stone">
          <div className="rounded-xl border border-line bg-paper px-3.5 py-2 text-center">
            <p className="font-sans font-semibold text-base text-char">{subjects.length}</p>
            <p className="text-[11px]">Subjects</p>
          </div>
          <div className="rounded-xl border border-line bg-paper px-3.5 py-2 text-center">
            <p className="font-sans font-semibold text-base text-char">{advising.length}</p>
            <p className="text-[11px]">Advising</p>
          </div>
        </div>
      </SpotlightCard>

      {/* Subjects Taught */}
      <section className="space-y-3">
        <h3 className="font-sans font-semibold text-base flex items-center gap-2 text-char">
          <BookOpen size={16} className="text-rust" /> Subjects taught ({subjects.length})
        </h3>
        {subjects.length === 0 ? (
          <Empty title="No subjects assigned">This teacher has not been assigned any subjects yet.</Empty>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {subjects.map((s) => (
              <Link
                key={s._id}
                href={`/teacher/batches/${s.batchId}`}
                className="block group min-w-0 cursor-pointer"
              >
                <SpotlightCard
                  variant="surface"
                  className="p-5 h-full space-y-2.5 transition-transform duration-200 group-hover:-translate-y-0.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-sans font-semibold text-base text-char truncate group-hover:text-rust transition-colors">
                        {s.subject}
                      </p>
                      <p className="text-xs text-stone truncate mt-0.5">
                        {[s.batchName, s.subjectCode].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {s.credits != null && (
                      <span className="rounded-full bg-paper border border-line px-2.5 py-0.5 text-[11px] font-label text-stone shrink-0">
                        {s.credits} credits
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone pt-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {s.hoursPerWeek != null && (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} /> {s.hoursPerWeek} h/wk
                        </span>
                      )}
                      {(s.startDate || s.endDate) && (
                        <span>
                          {fmtDate(s.startDate)} – {fmtDate(s.endDate)}
                        </span>
                      )}
                    </div>
                    <ArrowRight
                      size={13}
                      className="text-stone opacity-0 group-hover:opacity-100 group-hover:text-rust transition-all shrink-0"
                    />
                  </div>
                </SpotlightCard>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Faculty Advisor Classes */}
      {advising.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-sans font-semibold text-base flex items-center gap-2 text-char">
            <Star size={16} className="text-rust" /> Faculty advisor ({advising.length})
          </h3>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {advising.map((b) => (
              <Link
                key={b._id}
                href={`/teacher/batches/${b._id}`}
                className="block group min-w-0 cursor-pointer"
              >
                <SpotlightCard
                  variant="surface"
                  className="p-5 h-full flex items-center justify-between gap-3 transition-transform duration-200 group-hover:-translate-y-0.5"
                >
                  <div className="min-w-0">
                    <p className="font-sans font-semibold text-base text-char truncate group-hover:text-rust transition-colors">
                      {b.name}
                    </p>
                    <p className="text-xs text-stone mt-1">
                      {[b.code, b.year].filter(Boolean).join(" · ") || "Class"}
                    </p>
                  </div>
                  <ArrowRight
                    size={14}
                    className="text-stone opacity-0 group-hover:opacity-100 group-hover:text-rust transition-all shrink-0"
                  />
                </SpotlightCard>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
