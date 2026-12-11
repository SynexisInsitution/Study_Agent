import Link from "next/link";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import AuthLink from "@/components/landing/AuthLink";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import ThemeToggle from "./ThemeToggle";
import { AUDIENCES, getContent, type Audience, type Feature, type Flow } from "./content";

// ─── Nav ───────────────────────────────────────────────────────────────────
export function LandingNav() {
  const groups = [
    { title: "For teachers", href: "/", items: ["Live viva", "Section access", "Scored reports"] },
    { title: "For institutions", href: "/institutions", items: ["Viva at scale", "Access control", "Analytics"] },
    { title: "For companies", href: "/companies", items: ["Multi-round AI", "Auto-scheduling"] },
  ];
  return (
    <header className="rb-header sticky top-0 z-50 border-b border-white/[0.08] bg-[#060608]/80 backdrop-blur-md">
      <nav className="max-w-[1280px] mx-auto h-[72px] px-6 lg:px-10 flex items-center justify-between">
        <div className="flex items-center gap-10">
          <Link href="/" className="shrink-0 cursor-pointer" aria-label="Synexis home">
            <Logo className="rb-text-main text-white" />
          </Link>
          <ul className="hidden md:flex items-center gap-7 text-sm text-zinc-400 rb-text-muted">
            <li className="relative group">
              <button
                type="button"
                className="flex items-center gap-1 py-6 hover:text-white rb-text-main transition-colors cursor-pointer"
              >
                Products <span aria-hidden className="text-xs">▾</span>
              </button>
              <div className="rb-surface invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-all duration-150 absolute left-0 top-full -mt-1 w-[600px] rounded-2xl grid grid-cols-3 gap-6 p-6 bg-[#0b0b0f] border border-white/[0.1] shadow-2xl">
                {groups.map((g) => (
                  <div key={g.title}>
                    <Link
                      href={g.href}
                      className="text-xs font-semibold uppercase tracking-wider text-indigo-400 cursor-pointer"
                    >
                      {g.title}
                    </Link>
                    <ul className="mt-3 space-y-2 text-sm text-zinc-300 rb-text-main">
                      {g.items.map((i) => (
                        <li key={i}>
                          <Link href={g.href} className="hover:text-indigo-400 transition-colors cursor-pointer">
                            {i}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </li>
            <li>
              <Link href="/" className="hover:text-white rb-text-main transition-colors cursor-pointer">
                For teachers
              </Link>
            </li>
            <li>
              <Link href="/institutions" className="hover:text-white rb-text-main transition-colors cursor-pointer">
                For institutions
              </Link>
            </li>
            <li>
              <Link href="/companies" className="hover:text-white rb-text-main transition-colors cursor-pointer">
                For companies
              </Link>
            </li>
          </ul>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <AuthLink className="rb-btn-primary rounded-full bg-white text-zinc-950 font-medium text-sm px-5 py-2.5 hover:bg-zinc-200 transition-colors cursor-pointer">
            Sign in
          </AuthLink>
        </div>
      </nav>
    </header>
  );
}

// ─── Footer ────────────────────────────────────────────────────────────────
export function LandingFooter() {
  const cols = [
    { title: "Teachers", links: [["Live viva", "/"], ["Assignments", "/"], ["Start free", "/login"]] },
    { title: "Institutions", links: [["Viva at scale", "/institutions"], ["Analytics", "/institutions"], ["Sign in", "/login"]] },
    { title: "Companies", links: [["Multi-round hiring", "/companies"]] },
  ];
  return (
    <footer className="rb-divider border-t border-white/[0.08]">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-14 grid md:grid-cols-[1.4fr_repeat(3,1fr)] gap-10">
        <div>
          <Logo size={26} className="rb-text-main text-white" />
          <p className="rb-text-muted mt-3 text-sm text-zinc-400 max-w-xs leading-relaxed">
            AI tutoring and spoken viva, built on your own curriculum.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">{c.title}</p>
            <ul className="mt-4 space-y-2.5 text-sm text-zinc-400 rb-text-muted">
              {c.links.map(([l, h]) => (
                <li key={l}>
                  <Link href={h} className="hover:text-white rb-text-main transition-colors cursor-pointer">
                    {l}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="rb-divider border-t border-white/[0.08] max-w-[1280px] mx-auto px-6 lg:px-10 py-6 text-xs text-zinc-500 rb-text-subtle flex flex-col sm:flex-row justify-between gap-2">
        <span>© {new Date().getFullYear()} Synexis</span>
        <span>Built by Krishna Faujdar</span>
      </div>
    </footer>
  );
}

export function AudienceToggle({ active }: { active: Audience }) {
  return (
    <div
      role="tablist"
      aria-label="Choose your audience"
      className="rb-surface inline-flex flex-wrap gap-1 rounded-full border border-white/[0.1] bg-[#0b0b0f] p-1"
    >
      {AUDIENCES.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          role="tab"
          aria-selected={a.id === active}
          className={`rounded-full px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
            a.id === active
              ? "rb-btn-primary bg-white text-zinc-950"
              : "text-zinc-400 rb-text-muted hover:text-white"
          }`}
        >
          {a.label}
        </Link>
      ))}
    </div>
  );
}

// ─── Hero flow diagram ─────────────────────────────────────────────────────
function FlowDiagram({ flow }: { flow: Flow }) {
  return (
    <SpotlightCard variant="dark" className="rb-surface p-6 lg:p-7">
      <div className="relative grid grid-cols-[1fr_auto] gap-6 items-start">
        <div>
          <p className="text-center text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase mb-5">
            {flow.title}
          </p>
          <div className="flex flex-col items-center">
            <div className="rb-surface-soft rounded-xl border border-white/[0.1] bg-white/[0.04] px-5 py-2.5 text-sm font-semibold rb-text-main">
              {flow.start}
            </div>
            <div className="w-px h-5 bg-white/[0.14] rb-divider" />
            <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
              {flow.branches.map((b) => (
                <div
                  key={b}
                  className="rb-surface-soft rounded-xl border border-white/[0.08] bg-white/[0.03] text-xs text-center py-2.5 px-2 text-zinc-300 rb-text-main"
                >
                  {b}
                </div>
              ))}
            </div>
            <div className="w-px h-5 bg-white/[0.14] rb-divider" />
            <div className="rb-surface-soft rounded-xl border border-white/[0.1] bg-white/[0.03] w-full max-w-md p-4">
              <div className="flex justify-between text-xs font-medium">
                <span className="rb-text-main text-white">{flow.enrolled.label}</span>
                <span className="text-indigo-400 font-semibold">{flow.enrolled.pct}</span>
              </div>
              <div className="mt-3 flex justify-around">
                {Array.from({ length: 10 }, (_, i) => (
                  <span
                    key={i}
                    className={`w-2.5 h-2.5 rounded-full ${
                      i % 2 === 0 ? "bg-indigo-400" : "bg-white/15"
                    }`}
                  />
                ))}
              </div>
            </div>
            <p className="text-[11px] font-medium tracking-wider uppercase text-indigo-400 my-2.5">
              ▸ {flow.between[0]}
            </p>
            <div className="w-full max-w-md rounded-xl p-4 border border-dashed border-indigo-400/50 bg-indigo-500/[0.06]">
              <div className="flex justify-between text-xs font-medium uppercase tracking-wider">
                <span className="text-indigo-400">{flow.loop.label}</span>
                <span className="text-indigo-400 font-semibold">LIVE</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {flow.loop.rounds.map((r) => (
                  <div
                    key={r}
                    className="rb-surface-soft rounded-lg border border-white/[0.08] bg-white/[0.04] text-xs text-center py-2 rb-text-main"
                  >
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <p className="text-[11px] font-medium tracking-wider uppercase text-indigo-400 my-2.5">
              ▸ {flow.between[1]}
            </p>
            <div className="w-full max-w-md rounded-xl p-4 border border-indigo-400/50 bg-indigo-500/[0.08] flex items-center justify-between">
              <span className="text-sm font-medium rb-text-main">{flow.outcome.label}</span>
              <span className="text-indigo-400 font-semibold text-sm">{flow.outcome.pct}</span>
            </div>
          </div>
        </div>
        <div className="hidden xl:block border-l border-white/[0.08] rb-divider pl-5 w-52">
          <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-zinc-500 rb-text-subtle mb-5">
            Stages
          </p>
          <ol className="space-y-4">
            {flow.stages.map((s) => (
              <li key={s.name} className="group relative">
                <span className="absolute -left-[25px] top-1.5 w-2 h-2 rounded-full bg-indigo-400" aria-hidden />
                <p className="text-xs font-medium text-zinc-300 rb-text-main group-hover:text-indigo-400 transition-colors cursor-default">
                  {s.name}
                </p>
                <p className="text-[11px] text-zinc-500 rb-text-subtle max-h-0 overflow-hidden group-hover:max-h-20 transition-all duration-300">
                  {s.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </SpotlightCard>
  );
}

// ─── Product mocks ─────────────────────────────────────────────────────────
function MockFrame({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SpotlightCard variant="dark" className="rb-surface overflow-hidden">
      <div className="rb-divider flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
        <span className="rb-text-main font-semibold text-sm text-white">{title}</span>
        {right}
      </div>
      {children}
    </SpotlightCard>
  );
}

function Mock({ kind }: { kind: Feature["mock"] }) {
  if (kind === "viva")
    return (
      <MockFrame
        title="Viva · Laws of Motion"
        right={<span className="text-xs rounded-full border border-indigo-400/40 bg-indigo-500/10 text-indigo-400 px-3 py-1">◷ 08:42</span>}
      >
        <div className="grid sm:grid-cols-[1.2fr_1fr] text-sm">
          <div className="p-5 border-b sm:border-b-0 sm:border-r border-white/[0.08] rb-divider">
            <p className="rb-text-main font-semibold mb-2.5 text-white">Question 3 of 6</p>
            <p className="rb-text-muted text-zinc-400 leading-relaxed">
              A <b className="rb-text-main text-white">2 kg</b> block rests on a frictionless surface. Explain what happens when a{" "}
              <b className="rb-text-main text-white">10 N</b> force acts on it, and <b className="rb-text-main text-white">why</b>.
            </p>
            <p className="rb-text-subtle mt-5 text-[11px] uppercase tracking-wider text-zinc-500">Source</p>
            <p className="rb-surface-soft mt-2 text-xs text-zinc-400 rb-text-muted rounded-lg border border-white/[0.08] p-3 bg-white/[0.03]">
              Ch. 5 · Newton&apos;s second law, §5.4
            </p>
            <div className="mt-5 flex items-end gap-1 h-6" aria-hidden>
              {[3, 5, 2, 6, 4, 6, 3, 5, 2, 4].map((h, i) => (
                <span key={i} className="w-1.5 rounded-full bg-indigo-400/80" style={{ height: `${h * 4}px` }} />
              ))}
            </div>
          </div>
          <div className="p-5">
            <p className="rb-text-main font-semibold mb-3 text-white">Status</p>
            <div className="flex justify-between text-zinc-400 rb-text-muted"><span>Student</span><span className="text-indigo-400">speaking</span></div>
            <div className="flex justify-between text-zinc-400 rb-text-muted mt-1"><span>Examiner</span><span className="text-indigo-400">listening</span></div>
            <p className="rb-text-main font-semibold mt-5 mb-2.5 text-white">Conversation</p>
            <p className="text-zinc-400 rb-text-muted text-xs leading-relaxed">
              <span className="text-indigo-400 font-semibold mr-2">examiner</span>Good. Now, why doesn&apos;t mass change here?
            </p>
            <p className="text-zinc-400 rb-text-muted text-xs leading-relaxed mt-3">
              <span className="text-emerald-400 font-semibold mr-2">student</span>Because acceleration is F over m…
            </p>
          </div>
        </div>
      </MockFrame>
    );
  if (kind === "matrix") {
    const rows = ["Ch 1 · Units", "Ch 2 · Motion", "Ch 3 · Laws", "Ch 4 · Work"];
    const cols = ["10-A", "10-B", "10-C"];
    const on = [[1, 1, 1], [1, 1, 0], [1, 0, 0], [0, 0, 0]];
    return (
      <MockFrame title="Section access" right={<span className="rb-text-subtle text-xs text-zinc-400">Physics · Term 1</span>}>
        <table className="w-full text-sm">
          <thead>
            <tr className="rb-text-subtle text-xs text-zinc-400">
              <th className="text-left font-medium p-4">Section</th>
              {cols.map((c) => <th key={c} className="font-medium p-4">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r} className="rb-divider border-t border-white/[0.08]">
                <td className="p-4 rb-text-main">{r}</td>
                {on[i].map((v, j) => (
                  <td key={j} className="p-4 text-center">
                    <span
                      className={`inline-block w-9 h-5 rounded-full border ${
                        v ? "bg-indigo-500 border-indigo-500" : "border-white/[0.15] bg-white/[0.04]"
                      }`}
                      aria-label={v ? "open" : "locked"}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </MockFrame>
    );
  }
  if (kind === "reports") {
    const cards = [
      { name: "Aarav S.", score: 86, weak: ["Friction"], status: "On track" },
      { name: "Meera K.", score: 54, weak: ["Newton's 3rd law", "FBDs"], status: "Needs help" },
    ];
    return (
      <div className="grid sm:grid-cols-2 gap-4">
        {cards.map((c) => (
          <SpotlightCard key={c.name} variant="dark" className="rb-surface p-5">
            <div className="flex justify-between items-start">
              <p className="rb-text-main font-semibold text-white">{c.name}</p>
              <span className={`text-xl font-bold ${c.score < 60 ? "text-indigo-400" : "rb-text-main text-white"}`}>{c.score}%</span>
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${c.score}%` }} />
            </div>
            <p className="rb-text-subtle mt-4 text-[11px] uppercase tracking-wider text-zinc-500">Weak topics</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {c.weak.map((w) => (
                <span key={w} className="rb-pill text-xs rounded-full border border-white/[0.1] px-2.5 py-0.5 bg-white/[0.04]">
                  {w}
                </span>
              ))}
            </div>
            <div className="mt-5 flex gap-2">
              <span className="rb-pill text-xs rounded-lg border border-white/[0.1] px-3 py-1.5">Transcript</span>
              <span className={`text-xs rounded-lg px-3 py-1.5 ${c.score < 60 ? "bg-indigo-500 text-white" : "rb-pill border border-white/[0.1]"}`}>
                {c.status}
              </span>
            </div>
          </SpotlightCard>
        ))}
      </div>
    );
  }
  const rows = [
    ["Laws of Motion viva", "10-A", "28/32", "74%"],
    ["Units & Measurement", "10-B", "30/30", "81%"],
    ["Work & Energy", "10-C", "12/31", "—"],
  ];
  return (
    <MockFrame title="Assignments" right={<span className="text-xs rounded-full bg-indigo-500 text-white px-3 py-1">+ New</span>}>
      <table className="w-full text-sm">
        <thead>
          <tr className="rb-text-subtle text-xs text-zinc-400 text-left">
            {["Assignment", "Group", "Done", "Avg"].map((h) => <th key={h} className="font-medium p-4">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="rb-divider border-t border-white/[0.08]">
              {r.map((c, i) => <td key={i} className={`p-4 ${i === 3 ? "text-indigo-400 font-medium" : "rb-text-main"}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </MockFrame>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────
export default function AudienceLanding({ audience }: { audience: "teachers" | "institutions" }) {
  const c = getContent(audience);
  const isTeacher = audience === "teachers";

  return (
    <div className="rb-theme isolate min-h-screen font-sans antialiased">
      <LandingNav />
      <main>
        {/* Hero */}
        <section className="max-w-[1280px] mx-auto px-6 lg:px-10 pt-14 lg:pt-24 pb-20 grid lg:grid-cols-[1fr_1.05fr] gap-12 lg:gap-16 items-center">
          <div className="rb-fade-up">
            <span className="rb-pill inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-300">
              <Sparkles size={13} className="text-indigo-400" />
              {isTeacher ? "Synexis for Teachers & Students" : "Synexis for Institutions"}
            </span>
            <h1 className="rb-text-main mt-6 font-semibold text-4xl sm:text-5xl lg:text-6xl leading-[1.06] tracking-tight text-white">
              {c.headline}
            </h1>
            <div className="mt-8">
              <AudienceToggle active={audience} />
            </div>
            <p className="rb-text-muted mt-6 text-lg text-zinc-400 leading-relaxed max-w-xl">{c.sub}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <AuthLink
                id="cta-primary"
                className="rb-btn-primary rounded-full inline-flex items-center gap-2 bg-white text-zinc-950 font-medium px-6 py-3.5 text-sm hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                {c.primaryCta} <ArrowRight size={15} />
              </AuthLink>
              <a
                href="#features"
                className="rb-btn-ghost rounded-full inline-flex items-center gap-2 border border-white/[0.14] bg-white/[0.04] text-white font-medium px-6 py-3.5 text-sm hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Explore capabilities
              </a>
            </div>
          </div>
          <FlowDiagram flow={c.flow} />
        </section>

        {/* Features */}
        <section id="features" className="rb-divider border-t border-white/[0.08] scroll-mt-20">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-20">
            <p className="text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase">Capabilities</p>
            <h2 className="rb-text-main font-semibold text-3xl lg:text-4xl mt-3 tracking-tight text-white">
              One engine. Four moves.
            </h2>
            <div className="mt-14 space-y-20">
              {c.features.map((f, i) => (
                <div key={f.tag} className="grid lg:grid-cols-[1.2fr_1fr] gap-10 items-center">
                  <div className={i % 2 ? "lg:order-2" : ""}><Mock kind={f.mock} /></div>
                  <div>
                    <p className="text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase">
                      {String(i + 1).padStart(2, "0")} · {f.tag}
                    </p>
                    <h3 className="rb-text-main font-semibold text-2xl lg:text-3xl mt-3 leading-tight tracking-tight text-white">
                      {f.title}
                    </h3>
                    <p className="rb-text-muted mt-4 text-base text-zinc-400 leading-relaxed">{f.desc}</p>
                    <AuthLink className="mt-6 inline-flex items-center gap-1.5 text-sm text-indigo-400 font-medium hover:underline underline-offset-4 cursor-pointer">
                      {f.cta} <ArrowRight size={14} />
                    </AuthLink>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Stats band */}
        <section className="rb-divider border-t border-white/[0.08]">
          <dl className="max-w-[1280px] mx-auto px-6 lg:px-10 py-14 grid sm:grid-cols-3 gap-6">
            {c.stats.map((s) => (
              <SpotlightCard key={s.label} variant="dark" className="rb-surface p-6">
                <dt className="text-4xl font-semibold text-indigo-400">{s.val}</dt>
                <dd className="rb-text-muted mt-2 text-sm text-zinc-400">{s.label}</dd>
              </SpotlightCard>
            ))}
          </dl>
        </section>

        {/* Audience split */}
        <section className="max-w-[1280px] mx-auto px-6 lg:px-10 py-16 grid md:grid-cols-2 gap-6">
          {[
            { href: "/", label: "For teachers", title: "Your chapter, followed up for every student.", pts: ["Voice viva from your own notes", "Release sections as you teach them", "Per-topic scores and transcripts"], active: isTeacher },
            { href: "/institutions", label: "For institutions", title: "One curriculum. Every class in view.", pts: ["Shared syllabus library", "Teacher- and role-level access", "Analytics across departments"], active: !isTeacher },
          ].map((p) => (
            <Link key={p.href} href={p.href} className="group block cursor-pointer">
              <SpotlightCard variant="dark" className="rb-surface p-8 h-full">
                <p className="text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase">{p.label}</p>
                <h3 className="rb-text-main font-semibold text-2xl mt-3 leading-tight text-white">{p.title}</h3>
                <ul className="rb-text-muted mt-5 space-y-2.5 text-sm text-zinc-400">
                  {p.pts.map((x) => (
                    <li key={x} className="flex items-center gap-2.5">
                      <Check size={14} className="text-indigo-400 shrink-0" />
                      {x}
                    </li>
                  ))}
                </ul>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-400 group-hover:underline underline-offset-4">
                  {p.active ? "You're here" : "Explore"} <ArrowRight size={14} />
                </span>
              </SpotlightCard>
            </Link>
          ))}
        </section>

        {/* Closing CTA */}
        <section className="max-w-[1280px] mx-auto px-6 lg:px-10 pb-20">
          <SpotlightCard variant="dark" className="rb-surface p-8 lg:p-14 grid lg:grid-cols-[1.2fr_1fr] gap-10 items-center">
            <div>
              <h2 className="rb-text-main font-semibold text-3xl lg:text-4xl leading-tight tracking-tight text-white">
                {c.closing.title}
              </h2>
              <p className="rb-text-muted mt-4 text-zinc-400 text-base leading-relaxed">{c.closing.sub}</p>
            </div>
            <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-end gap-5">
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-zinc-400 rb-text-muted">
                {c.closing.checklist.map((x) => (
                  <li key={x} className="flex items-center gap-2">
                    <Check size={13} className="text-indigo-400" />
                    {x}
                  </li>
                ))}
              </ul>
              <AuthLink
                id="cta-bottom"
                className="rb-btn-primary rounded-full inline-flex items-center gap-2 bg-white text-zinc-950 font-medium px-6 py-3.5 text-sm hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                {c.primaryCta} <ArrowRight size={15} />
              </AuthLink>
            </div>
          </SpotlightCard>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
