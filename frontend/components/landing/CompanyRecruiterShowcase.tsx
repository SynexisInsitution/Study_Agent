"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Layers,
  Mic,
  Rocket,
  Send,
  Sparkles,
  User,
  Video,
  Workflow,
} from "lucide-react";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";
import Squares from "@/components/reactbits/Squares";
import Magnet from "@/components/reactbits/Magnet";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import { AudienceToggle } from "./AudienceLanding";

type Round = {
  id: string;
  step: string;
  title: string;
  short: string;
  desc: string;
  Icon: typeof FileSearch;
  integrations: string[];
  previewTitle: string;
  previewLines: { label: string; value: string; status?: "live" | "done" }[];
};

const ROUNDS: Round[] = [
  {
    id: "screening",
    step: "01",
    title: "AI Resume & Rubric Screening",
    short: "Auto-shortlist",
    desc: "Every applicant is evaluated against your role rubric—skills, project depth, and constraints—so recruiters only review qualified candidates.",
    Icon: FileSearch,
    integrations: ["ATS Sync", "Rubric Engine", "Email Alerts"],
    previewTitle: "Round 01 · Screening Queue",
    previewLines: [
      { label: "Applicants parsed", value: "142 resumes", status: "done" },
      { label: "Rubric match ≥ 80%", value: "19 shortlisted", status: "live" },
      { label: "Auto-invite sent", value: "Round 02 Viva", status: "done" },
    ],
  },
  {
    id: "viva",
    step: "02",
    title: "Spoken AI Technical Viva",
    short: "Voice assessment",
    desc: "An adaptive voice examiner interviews candidates on system design, core fundamentals, and their own projects with real-time follow-up probes.",
    Icon: Mic,
    integrations: ["Voice AI", "Role Docs", "Transcript"],
    previewTitle: "Round 02 · Live AI Viva",
    previewLines: [
      { label: "Format", value: "15-min spoken viva", status: "live" },
      { label: "Follow-up depth", value: "Adaptive probing", status: "done" },
      { label: "Scoring", value: "Per-topic rubric", status: "done" },
    ],
  },
  {
    id: "calendar",
    step: "03",
    title: "Calendar & Google Meet Sync",
    short: "Zero back-and-forth",
    desc: "Once a candidate clears the AI viva, Synexis checks interviewer availability, books the slot on Google Calendar, and attaches a Meet link.",
    Icon: Calendar,
    integrations: ["Google Calendar", "Google Meet", "Reminders"],
    previewTitle: "Round 03 · Auto-Scheduled",
    previewLines: [
      { label: "Calendar sync", value: "Panel availability matched", status: "done" },
      { label: "Meeting link", value: "meet.google.com/syn-x9k", status: "live" },
      { label: "Reminders", value: "24h & 15m before", status: "done" },
    ],
  },
  {
    id: "panel",
    step: "04",
    title: "Panel Brief & Final Scorecard",
    short: "Hire decision",
    desc: "Interviewers walk into the final Meet with a concise brief—viva transcript, strengths, weak spots, and a structured hire recommendation.",
    Icon: ClipboardCheck,
    integrations: ["Scorecard", "Slack Digest", "Offer Workflow"],
    previewTitle: "Round 04 · Decision Brief",
    previewLines: [
      { label: "Viva score", value: "88 / 100", status: "done" },
      { label: "Flagged strengths", value: "Distributed systems, SQL", status: "done" },
      { label: "Recommendation", value: "Strong Hire", status: "live" },
    ],
  },
];

const INTEGRATIONS = [
  { name: "Google Calendar", desc: "Two-way panel availability & auto-booking.", Icon: Calendar },
  { name: "Google Meet", desc: "Instant meeting links & calendar invites.", Icon: Video },
  { name: "AI Viva Agent", desc: "24/7 spoken screening grounded in role docs.", Icon: Bot },
  { name: "ATS & Webhooks", desc: "Push scorecards & transcripts to your stack.", Icon: Workflow },
];

const ROUND_OPTIONS = [
  "AI Resume Screening",
  "Spoken AI Viva",
  "Calendar & Meet Sync",
  "Panel Scorecard",
];

const JOB_STAGES = [
  { name: "Post role & rubric", detail: "Upload JD, must-have skills, and evaluation criteria." },
  { name: "AI resume screening", detail: "Every applicant is ranked against your rubric automatically." },
  { name: "Spoken AI tech viva", detail: "Voice agent probes fundamentals and project depth 24/7." },
  { name: "System & coding round", detail: "Role-specific problem solving with live follow-ups." },
  { name: "Calendar & Meet sync", detail: "Checks panel availability and sends Google Meet invites." },
  { name: "Panel brief & scorecard", detail: "Interviewers receive transcripts, scores, and weak spots." },
  { name: "Offer & ATS sync", detail: "Final hire decision synced back to your hiring stack." },
];

function JobHiringFlowBlock() {
  return (
    <SpotlightCard className="p-6 sm:p-8 relative overflow-hidden">
      {/* Small Rocket gliding smoothly around the UI perimeter */}
      <motion.div
        aria-hidden
        initial={{ x: 24, y: 18, rotate: 45 }}
        animate={{
          x: [24, 340, 680, 340, 24],
          y: [18, 8, 22, 34, 18],
          rotate: [45, 75, 115, -75, 45],
        }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="hidden lg:flex pointer-events-none absolute top-3 left-6 z-20 items-center gap-1.5 rounded-full border border-white/15 bg-[#13131A]/90 px-2.5 py-1 shadow-[0_0_20px_rgba(255,255,255,0.14)] backdrop-blur-sm"
      >
        <Rocket size={13} className="text-white" />
        <span className="text-[10px] font-mono text-zinc-300">Autopilot</span>
      </motion.div>

      <div className="grid xl:grid-cols-[1fr_260px] gap-8 items-start pt-4 lg:pt-6">
        {/* Main architectural job interview flow */}
        <div className="flex flex-col items-center">
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-zinc-400 mb-5">
            End-to-End Job Interview Flow
          </span>

          <div className="rounded-xl border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,255,255,0.06)] inline-flex items-center gap-2">
            <Layers size={14} className="text-zinc-300" />
            Post a job &amp; rubric
          </div>

          <div className="w-px h-5 bg-white/[0.12]" />

          <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
            {["Parse JD skills", "Build rubric", "Sync calendars"].map((b) => (
              <div
                key={b}
                className="rounded-xl border border-white/[0.08] bg-white/[0.02] text-xs text-zinc-300 text-center py-2.5 px-2 font-medium"
              >
                {b}
              </div>
            ))}
          </div>

          <div className="w-px h-5 bg-white/[0.12]" />

          <div className="w-full max-w-md rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="font-semibold text-white">Candidates apply</span>
              <span className="font-mono font-semibold text-white">100%</span>
            </div>
            <div className="mt-3 flex items-center justify-between px-1">
              {Array.from({ length: 10 }, (_, i) => (
                <User
                  key={i}
                  size={15}
                  className={i < 3 ? "text-white" : "text-zinc-600"}
                />
              ))}
            </div>
          </div>

          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 my-3">
            ▸ AI Resume Screening · Auto-Shortlist
          </p>

          <div className="w-full max-w-md rounded-xl border border-dashed border-white/25 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between text-xs font-mono uppercase tracking-[0.14em]">
              <span className="text-zinc-300 inline-flex items-center gap-1.5">
                <Mic size={12} /> Multi-Interview Loop
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {["AI Tech Viva", "System Design", "Calendar & Meet"].map((r) => (
                <div
                  key={r}
                  className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] text-xs text-zinc-200 text-center py-2 px-1 font-medium"
                >
                  {r}
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 my-3">
            ▸ Panel Brief · Final Scorecard
          </p>

          <div className="w-full max-w-md rounded-xl border border-white/20 bg-white/[0.04] px-4 py-3 flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-white">Offer ready</span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-zinc-300">
                <User size={14} />
                <User size={14} />
              </span>
              <span className="font-mono text-sm font-semibold text-white">Top 8%</span>
            </div>
          </div>
        </div>

        {/* Right 7-stage rail */}
        <div className="hidden xl:block border-l border-white/[0.08] pl-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500 mb-5">Pipeline Stages</p>
          <ol className="space-y-4">
            {JOB_STAGES.map((s, i) => (
              <li key={s.name} className="group relative">
                <span
                  aria-hidden
                  className={`absolute -left-[29px] top-1.5 w-2 h-2 rounded-full transition-colors ${
                    i === 0 ? "bg-white" : "bg-white/25 group-hover:bg-white"
                  }`}
                />
                <p className="text-xs font-medium text-zinc-300 group-hover:text-white transition-colors">
                  {s.name}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{s.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </SpotlightCard>
  );
}

export default function CompanyRecruiterShowcase() {
  const [activeRound, setActiveRound] = useState(0);
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [hiringVolume, setHiringVolume] = useState("5–15 hires / quarter");
  const [calendarProvider, setCalendarProvider] = useState("Google Workspace (Calendar + Meet)");
  const [selectedRounds, setSelectedRounds] = useState<string[]>(ROUND_OPTIONS);
  const [notes, setNotes] = useState("");
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const current = ROUNDS[activeRound];

  const toggleRound = (r: string) => {
    setSelectedRounds((prev) =>
      prev.includes(r) ? (prev.length > 1 ? prev.filter((x) => x !== r) : prev) : [...prev, r]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !email.trim()) return;
    const code = `SYN-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    setSubmittedRef(code);
  };

  return (
    <main className="relative z-10">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.05]">
        <div aria-hidden className="absolute inset-0 z-0 opacity-75">
          <Squares direction="diagonal" speed={0.22} squareSize={48} />
        </div>

        <div className="relative z-10 max-w-[1260px] mx-auto px-6 lg:px-10 pt-16 lg:pt-24 pb-16 text-center">
          <div className="flex flex-col items-center gap-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#0B0B0F]/90 px-3.5 py-1 text-xs">
              <Sparkles size={12} className="text-zinc-300" />
              <ShinyText text="End-to-End AI Recruiter & Multi-Round Pipeline" speed={3.5} className="font-medium" />
            </div>
            <AudienceToggle active="companies" />
          </div>

          <div className="mt-7 flex justify-center">
            <BlurText
              text="Hire faster with an AI-managed multi-round pipeline."
              delay={55}
              animateBy="words"
              direction="bottom"
              className="justify-center text-4xl sm:text-5xl lg:text-[3.75rem] font-semibold tracking-tight text-white leading-[1.08] max-w-3xl"
            />
          </div>

          <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl mx-auto">
            From resume screening and spoken AI technical vivas to automatic Google Calendar &amp; Meet scheduling—every recruiting round runs in one connected flow.
          </p>

          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Magnet padding={55} magnetStrength={4}>
              <a
                href="#raise-request"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold shadow-[0_0_24px_rgba(255,255,255,0.18)] hover:bg-zinc-200 transition-all active:scale-[0.985]"
              >
                Raise a hiring request <ArrowRight size={15} />
              </a>
            </Magnet>
            <a
              href="#rounds"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] text-zinc-200 px-6 py-3 text-sm font-medium hover:bg-white/[0.07] hover:border-white/25 transition-all"
            >
              Explore 4-round flow
            </a>
          </div>
        </div>
      </section>

      {/* Full End-to-End Job Interview Flow with Orbiting Rocket */}
      <section className="max-w-[1260px] mx-auto px-6 lg:px-10 pt-14 pb-4">
        <AnimatedContent>
          <JobHiringFlowBlock />
        </AnimatedContent>
      </section>

      {/* Interactive Multi-Round System */}
      <section id="rounds" className="max-w-[1260px] mx-auto px-6 lg:px-10 py-16 scroll-mt-20">
        <AnimatedContent>
          <div className="max-w-xl mb-10">
            <span className="text-xs font-mono uppercase tracking-[0.18em] text-zinc-500">Multi-Round Architecture</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              Every round, managed by AI.
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-zinc-400">
              Select a stage to inspect how Synexis automates screening, vivas, calendar booking, and panel briefs.
            </p>
          </div>

          <div className="grid lg:grid-cols-12 gap-5 items-stretch">
            {/* Left 5-col: Round selector */}
            <div className="lg:col-span-5 flex flex-col gap-3">
              {ROUNDS.map((r, idx) => {
                const isActive = idx === activeRound;
                const Icon = r.Icon;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRound(idx)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all duration-200 cursor-pointer flex items-center gap-4 ${
                      isActive
                        ? "border-white/30 bg-white/[0.06] shadow-[0_0_28px_rgba(255,255,255,0.05)]"
                        : "border-white/[0.08] bg-[#0B0B0F] hover:border-white/20 hover:bg-white/[0.025]"
                    }`}
                  >
                    <span
                      className={`w-10 h-10 shrink-0 rounded-xl border flex items-center justify-center transition-colors ${
                        isActive ? "bg-white text-black border-white" : "bg-white/[0.03] border-white/10 text-zinc-400"
                      }`}
                    >
                      <Icon size={18} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
                          Round {r.step}
                        </span>
                        <span className="text-[11px] text-zinc-500">{r.short}</span>
                      </div>
                      <p className="text-sm font-semibold text-white mt-0.5 truncate">{r.title}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right 7-col: Active Round Details + AI Integration Preview */}
            <SpotlightCard className="lg:col-span-7 p-6 sm:p-8">
              <div className="h-full flex flex-col justify-between gap-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-mono text-zinc-300">
                      Round {current.step} · AI Managed
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {current.integrations.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-white/[0.08] bg-white/[0.02] px-2.5 py-0.5 text-[11px] text-zinc-400"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">{current.title}</h3>
                  <p className="mt-2.5 text-sm sm:text-base text-zinc-400 leading-relaxed">{current.desc}</p>
                </div>

                {/* Live pipeline preview box */}
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-3.5">
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                    <span className="text-xs font-mono text-zinc-300">{current.previewTitle}</span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Synced
                    </span>
                  </div>
                  {current.previewLines.map((line) => (
                    <div key={line.label} className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="text-zinc-400">{line.label}</span>
                      <span
                        className={`font-mono ${
                          line.status === "live" ? "text-white font-semibold" : "text-zinc-300"
                        }`}
                      >
                        {line.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </SpotlightCard>
          </div>
        </AnimatedContent>
      </section>

      {/* Integrations Strip */}
      <section className="max-w-[1260px] mx-auto px-6 lg:px-10 pb-16">
        <AnimatedContent>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {INTEGRATIONS.map(({ name, desc, Icon }) => (
              <SpotlightCard key={name} className="p-5">
                <div className="w-9 h-9 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-200">
                  <Icon size={17} />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-white">{name}</h3>
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{desc}</p>
              </SpotlightCard>
            ))}
          </div>
        </AnimatedContent>
      </section>

      {/* Raise a Hiring Request Form */}
      <section id="raise-request" className="max-w-[1260px] mx-auto px-6 lg:px-10 pb-24 scroll-mt-20">
        <AnimatedContent>
          <SpotlightCard className="p-7 sm:p-10 lg:p-12">
            <div className="grid lg:grid-cols-[0.95fr_1.15fr] gap-10 items-start">
              <div>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
                  Raise a Request
                </span>
                <h2 className="mt-4 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  Configure your AI hiring pipeline.
                </h2>
                <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
                  Tell us about the roles you&apos;re hiring for, the rounds you want automated, and your calendar stack. We&apos;ll provision your recruiter workspace.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-zinc-300">
                  {[
                    "Automatic Google Calendar & Meet slot booking",
                    "Custom role rubrics & spoken AI viva examiner",
                    "Structured scorecards & transcripts per candidate",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check size={15} className="text-white shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {submittedRef ? (
                <div className="rounded-2xl border border-white/[0.1] bg-white/[0.025] p-7 text-center animate-fade-up">
                  <div className="w-12 h-12 rounded-2xl bg-white text-black mx-auto flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <p className="mt-4 text-xs font-mono uppercase tracking-[0.18em] text-zinc-400">
                    Request Raised · {submittedRef}
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-white">We&apos;ve received your pipeline request</h3>
                  <p className="mt-2 text-sm text-zinc-400">
                    We&apos;ll reach out to <span className="text-zinc-200">{email}</span> with your{" "}
                    <span className="text-zinc-200">{company}</span> setup ({selectedRounds.length} rounds · {calendarProvider}).
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmittedRef(null)}
                    className="mt-6 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-5 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    Submit another request
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs text-zinc-400">Company name</span>
                      <input
                        required
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Acme Labs"
                        className="mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30 focus:ring-2 focus:ring-white/10 transition-all"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-zinc-400">Work email</span>
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="hiring@acmelabs.com"
                        className="mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30 focus:ring-2 focus:ring-white/10 transition-all"
                      />
                    </label>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs text-zinc-400">Primary role / department</span>
                      <input
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        placeholder="e.g. Backend Engineer, Sales"
                        className="mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30 focus:ring-2 focus:ring-white/10 transition-all"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-zinc-400">Hiring volume</span>
                      <select
                        value={hiringVolume}
                        onChange={(e) => setHiringVolume(e.target.value)}
                        className="mt-1.5 w-full rounded-xl bg-[#0D0D12] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/30"
                      >
                        <option>1–4 hires / quarter</option>
                        <option>5–15 hires / quarter</option>
                        <option>15–50 hires / quarter</option>
                        <option>50+ hires / quarter</option>
                      </select>
                    </label>
                  </div>

                  <div>
                    <span className="text-xs text-zinc-400 block mb-2">Rounds to automate</span>
                    <div className="flex flex-wrap gap-2">
                      {ROUND_OPTIONS.map((opt) => {
                        const on = selectedRounds.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleRound(opt)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-all cursor-pointer ${
                              on
                                ? "bg-white text-black border-white"
                                : "bg-white/[0.03] text-zinc-400 border-white/[0.1] hover:text-white"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-xs text-zinc-400">Calendar &amp; Meet integration</span>
                    <select
                      value={calendarProvider}
                      onChange={(e) => setCalendarProvider(e.target.value)}
                      className="mt-1.5 w-full rounded-xl bg-[#0D0D12] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/30"
                    >
                      <option>Google Workspace (Calendar + Meet)</option>
                      <option>Microsoft 365 (Outlook + Teams)</option>
                      <option>Calendly / Custom ATS Webhook</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs text-zinc-400">Additional notes (optional)</span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Share any ATS tools, custom rubrics, or timeline..."
                      className="mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30 focus:ring-2 focus:ring-white/10 transition-all resize-none"
                    />
                  </label>

                  <button
                    type="submit"
                    className="w-full rounded-full bg-white text-black hover:bg-zinc-200 px-6 py-3 text-sm font-semibold shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-all active:scale-[0.985] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send size={14} /> Raise hiring request
                  </button>
                </form>
              )}
            </div>
          </SpotlightCard>
        </AnimatedContent>
      </section>
    </main>
  );
}
