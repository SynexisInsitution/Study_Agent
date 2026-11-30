import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import AuthLink from "@/components/landing/AuthLink";
import ThemeToggle from "./ThemeToggle";
import { AUDIENCES, getContent, type Audience, type Feature, type Flow } from "./content";

// Shared styles
const mono = "font-label";
const btnPrimary = `${mono} inline-flex items-center justify-center gap-2 bg-rust text-paper-2 px-7 py-4 text-base font-medium hover:bg-rust-dark transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rust`;
const btnGhost = `${mono} inline-flex items-center justify-center gap-2 border border-rust text-rust px-7 py-4 text-base font-medium hover:bg-rust hover:text-paper-2 transition-colors`;
const box = "border border-line bg-paper-2";

const Person = ({ on = true }: { on?: boolean }) => (
  <svg viewBox="0 0 16 18" className={`w-4 h-[18px] ${on ? "fill-rust" : "fill-line"}`} aria-hidden>
    <circle cx="8" cy="5" r="4" />
    <path d="M0 18c0-5 3.5-7.5 8-7.5s8 2.5 8 7.5z" />
  </svg>
);

// ─── Nav ───────────────────────────────────────────────────────────────────
export function LandingNav() {
  const groups = [
    { title: "For teachers", href: "/", items: ["Live viva", "Section access", "Scored reports"] },
    { title: "For institutions", href: "/institutions", items: ["Viva at scale", "Access control", "Analytics"] },
    { title: "For companies", href: "/companies", items: ["Early access"] },
  ];
  return (
    <header className="sticky top-0 z-50 bg-paper/90 backdrop-blur border-b border-line">
      <nav className="max-w-[1320px] mx-auto h-[72px] px-6 lg:px-10 flex items-center justify-between">
        <div className="flex items-center gap-10">
          <Link href="/" className="shrink-0" aria-label="Synexis home"><Logo /></Link>
          <ul className="hidden md:flex items-center gap-8 text-stone">
            <li className="relative group">
              <button className="flex items-center gap-1 py-6 hover:text-char">
                Products <span aria-hidden className="text-xs">▾</span>
              </button>
              <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition absolute left-0 top-full -mt-2 w-[620px] grid grid-cols-3 gap-6 p-6 bg-paper-2 border border-line shadow-[0_18px_40px_rgba(28,26,23,0.08)]">
                {groups.map((g) => (
                  <div key={g.title}>
                    <Link href={g.href} className={`${mono} text-xs uppercase tracking-[0.2em] text-rust`}>
                      {g.title}
                    </Link>
                    <ul className="mt-3 space-y-2 text-sm text-char">
                      {g.items.map((i) => (
                        <li key={i}>
                          <Link href={g.href} className="hover:text-rust">{i}</Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </li>
            <li><a href="#how-it-works" className="hover:text-char">How it works</a></li>
            <li><Link href="/institutions" className="hover:text-char">For institutions</Link></li>
          </ul>
        </div>
        <div className="flex items-center gap-5">
          <ThemeToggle />
          <AuthLink className={`${mono} hidden sm:block text-char hover:text-rust cursor-pointer`}>Log in</AuthLink>
          <AuthLink className={`${mono} bg-rust text-paper-2 px-5 py-3 hover:bg-rust-dark transition-colors cursor-pointer`}>
            Sign up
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
    { title: "Institutions", links: [["Viva at scale", "/institutions"], ["Analytics", "/institutions"], ["Book a demo", "/login"]] },
    { title: "Companies", links: [["Early access", "/companies"]] },
  ];
  return (
    <footer className="border-t border-line bg-paper">
      <div className="max-w-[1320px] mx-auto px-6 lg:px-10 py-14 grid md:grid-cols-[1.4fr_repeat(3,1fr)] gap-10">
        <div>
          <Logo size={26} />
          <p className="mt-3 text-stone max-w-xs">AI tutoring and spoken viva, built on your own curriculum.</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className={`${mono} text-xs uppercase tracking-[0.2em] text-rust`}>{c.title}</p>
            <ul className="mt-4 space-y-2 text-stone">
              {c.links.map(([l, h]) => (
                <li key={l}><Link href={h} className="hover:text-char">{l}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className={`${mono} border-t border-line max-w-[1320px] mx-auto px-6 lg:px-10 py-6 text-xs text-stone flex flex-col sm:flex-row justify-between gap-2`}>
        <span>© {new Date().getFullYear()} Synexis</span>
        <span>Built by Krishna Faujdar</span>
      </div>
    </footer>
  );
}

export function AudienceToggle({ active }: { active: Audience }) {
  return (
    <div role="tablist" aria-label="Choose your audience" className={`${box} inline-flex flex-wrap p-1.5`}>
      {AUDIENCES.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          role="tab"
          aria-selected={a.id === active}
          className={`px-5 py-3 text-base transition-colors ${a.id === active ? "bg-rust text-paper-2" : "text-char hover:text-rust"}`}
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
    <div className="relative grid grid-cols-[1fr_auto] gap-8 items-start">
      <div>
        <p className={`${mono} text-center text-rust text-sm tracking-[0.25em] uppercase mb-6`}>{flow.title}</p>
        <div className="flex flex-col items-center text-char">
          <div className={`${box} ${mono} px-5 py-2.5 text-sm font-semibold`}>{flow.start}</div>
          <div className="w-px h-6 bg-line" />
          <div className="grid grid-cols-3 gap-3 w-full max-w-md">
            {flow.branches.map((b) => (
              <div key={b} className={`${box} ${mono} text-xs text-center py-3 px-2`}>{b}</div>
            ))}
          </div>
          <div className="w-px h-6 bg-line" />
          <div className={`${box} w-full max-w-md p-4`}>
            <div className={`${mono} flex justify-between text-sm`}>
              <span className="font-semibold">{flow.enrolled.label}</span>
              <span className="text-rust font-semibold">{flow.enrolled.pct}</span>
            </div>
            <div className="mt-3 flex justify-around">
              {Array.from({ length: 10 }, (_, i) => <Person key={i} on={i % 2 === 0} />)}
            </div>
          </div>
          <p className={`${mono} text-[11px] tracking-[0.15em] uppercase text-rust my-3`}>▸ {flow.between[0]}</p>
          <div className="w-full max-w-md p-4 border border-dashed border-rust bg-paper-2/60">
            <div className={`${mono} flex justify-between text-xs uppercase tracking-[0.15em]`}>
              <span className="text-rust">{flow.loop.label}</span>
              <span className="text-rust font-semibold text-sm">LIVE</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {flow.loop.rounds.map((r) => (
                <div key={r} className={`${box} ${mono} text-xs text-center py-2`}>{r}</div>
              ))}
            </div>
          </div>
          <p className={`${mono} text-[11px] tracking-[0.15em] uppercase text-rust my-3`}>▸ {flow.between[1]}</p>
          <div className="w-full max-w-md p-4 border border-rust bg-paper-2 flex items-center justify-between">
            <span className={`${mono} text-sm`}>{flow.outcome.label}</span>
            <span className="flex gap-2"><Person /><Person /></span>
            <span className={`${mono} text-rust font-semibold`}>{flow.outcome.pct}</span>
          </div>
        </div>
      </div>
      <div className="hidden xl:block border-l border-line pl-6 w-60">
        <p className={`${mono} text-xs tracking-[0.25em] uppercase text-stone mb-6`}>Stages</p>
        <ol className="space-y-5">
          {flow.stages.map((s) => (
            <li key={s.name} className="group relative">
              <span className="absolute -left-[27px] top-1.5 w-2 h-2 bg-rust" aria-hidden />
              <p className={`${mono} text-sm text-stone group-hover:text-rust transition-colors cursor-default`}>{s.name}</p>
              <p className="text-xs text-stone max-h-0 overflow-hidden group-hover:max-h-20 transition-all duration-300">
                {s.detail}
              </p>
            </li>
          ))}
        </ol>
        <p className={`${mono} mt-8 pt-4 border-t border-line text-[11px] tracking-[0.2em] uppercase text-stone`}>
          Hover a stage for detail
        </p>
      </div>
    </div>
  );
}

// ─── Product mocks ─────────────────────────────────────────────────────────
function MockFrame({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`${box} shadow-[0_24px_60px_rgba(28,26,23,0.08)]`}>
      <div className="flex items-center justify-between px-5 py-3 border-b border-line">
        <span className={`${mono} font-semibold text-sm`}>{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function Mock({ kind }: { kind: Feature["mock"] }) {
  if (kind === "viva")
    return (
      <MockFrame
        title="Viva · Laws of Motion"
        right={<span className={`${mono} text-xs border border-rust/40 text-rust px-3 py-1`}>◷ 08:42</span>}
      >
        <div className="grid sm:grid-cols-[1.2fr_1fr] text-sm">
          <div className="p-5 border-b sm:border-b-0 sm:border-r border-line">
            <p className={`${mono} font-semibold mb-3`}>Question 3 of 6</p>
            <p className="text-stone leading-relaxed">
              A <b className="text-char">2 kg</b> block rests on a frictionless surface. Explain what happens when a{" "}
              <b className="text-char">10 N</b> force acts on it, and <b className="text-char">why</b>.
            </p>
            <p className={`${mono} mt-5 text-xs uppercase tracking-[0.15em] text-stone`}>Source</p>
            <p className="mt-2 text-xs text-stone border border-line p-3 bg-paper">Ch. 5 · Newton&apos;s second law, §5.4</p>
            <div className="mt-5 flex items-end gap-1 h-6" aria-hidden>
              {[3, 5, 2, 6, 4, 6, 3, 5, 2, 4].map((h, i) => (
                <span key={i} className="w-2 bg-rust/70" style={{ height: `${h * 4}px` }} />
              ))}
            </div>
          </div>
          <div className="p-5">
            <p className={`${mono} font-semibold mb-3`}>Status</p>
            <div className="flex justify-between text-stone"><span>Student</span><span className="text-rust">speaking</span></div>
            <div className="flex justify-between text-stone mt-1"><span>Examiner</span><span className="text-rust">listening</span></div>
            <p className={`${mono} font-semibold mt-5 mb-3`}>Conversation</p>
            <p className="text-stone"><span className={`${mono} text-rust mr-2`}>examiner</span>Good. Now, why doesn&apos;t mass change here?</p>
            <p className="text-stone mt-3"><span className={`${mono} text-purple-600 mr-2`}>student</span>Because acceleration is F over m…</p>
          </div>
        </div>
      </MockFrame>
    );
  if (kind === "matrix") {
    const rows = ["Ch 1 · Units", "Ch 2 · Motion", "Ch 3 · Laws", "Ch 4 · Work"];
    const cols = ["10-A", "10-B", "10-C"];
    const on = [[1, 1, 1], [1, 1, 0], [1, 0, 0], [0, 0, 0]];
    return (
      <MockFrame title="Section access" right={<span className={`${mono} text-xs text-stone`}>Physics · Term 1</span>}>
        <table className="w-full text-sm">
          <thead>
            <tr className={`${mono} text-xs text-stone`}>
              <th className="text-left font-normal p-4">Section</th>
              {cols.map((c) => <th key={c} className="font-normal p-4">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r} className="border-t border-line">
                <td className="p-4">{r}</td>
                {on[i].map((v, j) => (
                  <td key={j} className="p-4 text-center">
                    <span className={`inline-block w-9 h-5 border ${v ? "bg-rust border-rust" : "border-line bg-paper"}`} aria-label={v ? "open" : "locked"} />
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
          <div key={c.name} className={`${box} p-5 shadow-[0_24px_60px_rgba(28,26,23,0.06)]`}>
            <div className="flex justify-between items-start">
              <p className="font-semibold">{c.name}</p>
              <span className={`${mono} text-xl font-bold ${c.score < 60 ? "text-rust" : "text-char"}`}>{c.score}%</span>
            </div>
            <div className="mt-3 h-1.5 bg-line"><div className="h-full bg-rust" style={{ width: `${c.score}%` }} /></div>
            <p className={`${mono} mt-4 text-xs uppercase tracking-[0.15em] text-stone`}>Weak topics</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {c.weak.map((w) => <span key={w} className="text-xs border border-line px-2 py-1 bg-paper">{w}</span>)}
            </div>
            <div className="mt-5 flex gap-2">
              <span className={`${mono} text-xs border border-line px-3 py-2`}>Transcript</span>
              <span className={`${mono} text-xs px-3 py-2 ${c.score < 60 ? "bg-rust text-paper-2" : "border border-line"}`}>{c.status}</span>
            </div>
          </div>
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
    <MockFrame title="Assignments" right={<span className={`${mono} text-xs bg-rust text-paper-2 px-3 py-1`}>+ New</span>}>
      <table className="w-full text-sm">
        <thead>
          <tr className={`${mono} text-xs text-stone text-left`}>
            {["Assignment", "Group", "Done", "Avg"].map((h) => <th key={h} className="font-normal p-4">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-line">
              {r.map((c, i) => <td key={i} className={`p-4 ${i === 3 ? `${mono} text-rust` : ""}`}>{c}</td>)}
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
    <div className="isolate min-h-screen bg-paper text-char font-sans antialiased selection:bg-rust selection:text-paper-2">
      <LandingNav />
      <main>
        {/* Hero */}
        <section className="max-w-[1320px] mx-auto px-6 lg:px-10 pt-16 lg:pt-28 pb-24 grid lg:grid-cols-[1fr_1.05fr] gap-16 items-center">
          <div>
            <h1 className={`${mono} font-bold text-[2.6rem] sm:text-6xl lg:text-[4.2rem] leading-[1.08] tracking-tight`}>
              {c.headline}
            </h1>
            <div className="mt-10"><AudienceToggle active={audience} /></div>
            <p className="mt-8 text-lg lg:text-xl text-stone leading-relaxed max-w-xl">{c.sub}</p>
            <div className="mt-10 flex flex-col sm:flex-row gap-4">
              <AuthLink id="cta-primary" className={btnPrimary}>{c.primaryCta} →</AuthLink>
              <a href="#how-it-works" className={btnGhost}>See how it works</a>
            </div>
          </div>
          <FlowDiagram flow={c.flow} />
        </section>

        {/* Features */}
        <section id="how-it-works" className="border-t border-line scroll-mt-20">
          <div className="max-w-[1320px] mx-auto px-6 lg:px-10 py-24">
            <p className={`${mono} text-rust text-sm tracking-[0.25em] uppercase`}>How it works</p>
            <h2 className={`${mono} font-bold text-4xl lg:text-5xl mt-4 tracking-tight`}>One engine. Four moves.</h2>
            <div className="mt-20 space-y-28">
              {c.features.map((f, i) => (
                <div key={f.tag} className="grid lg:grid-cols-[1.25fr_1fr] gap-12 items-center">
                  <div className={i % 2 ? "lg:order-2" : ""}><Mock kind={f.mock} /></div>
                  <div>
                    <p className={`${mono} text-rust text-sm tracking-[0.25em] uppercase`}>
                      {String(i + 1).padStart(2, "0")} · {f.tag}
                    </p>
                    <h3 className={`${mono} font-bold text-3xl lg:text-4xl mt-4 leading-tight tracking-tight`}>{f.title}</h3>
                    <p className="mt-6 text-lg text-stone leading-relaxed">{f.desc}</p>
                    <AuthLink className={`${mono} mt-8 inline-block text-rust font-semibold hover:underline underline-offset-4 cursor-pointer`}>
                      {f.cta} →
                    </AuthLink>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Stats band */}
        <section className="bg-char text-paper">
          <dl className="max-w-[1320px] mx-auto px-6 lg:px-10 py-16 grid sm:grid-cols-3 gap-10">
            {c.stats.map((s) => (
              <div key={s.label}>
                <dt className={`${mono} text-5xl font-bold text-rust`}>{s.val}</dt>
                <dd className="mt-3 text-paper/70">{s.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Audience split */}
        <section className="max-w-[1320px] mx-auto px-6 lg:px-10 py-24 grid md:grid-cols-2 gap-6">
          {[
            { href: "/", label: "For teachers", title: "Your chapter, followed up for every student.", pts: ["Voice viva from your own notes", "Release sections as you teach them", "Per-topic scores and transcripts"], active: isTeacher },
            { href: "/institutions", label: "For institutions", title: "One curriculum. Every class in view.", pts: ["Shared syllabus library", "Teacher- and role-level access", "Analytics across departments"], active: !isTeacher },
          ].map((p) => (
            <Link key={p.href} href={p.href} className={`group p-8 lg:p-10 border transition-colors ${p.active ? "border-rust bg-paper-2" : "border-line hover:border-rust"}`}>
              <p className={`${mono} text-rust text-sm tracking-[0.25em] uppercase`}>{p.label}</p>
              <h3 className={`${mono} font-bold text-2xl lg:text-3xl mt-4 leading-tight`}>{p.title}</h3>
              <ul className="mt-6 space-y-3 text-stone">
                {p.pts.map((x) => <li key={x} className="flex gap-3"><span className="text-rust">✓</span>{x}</li>)}
              </ul>
              <span className={`${mono} mt-8 inline-block text-rust group-hover:underline underline-offset-4`}>
                {p.active ? "You're here" : "Explore"} →
              </span>
            </Link>
          ))}
        </section>

        {/* Closing CTA */}
        <section className="border-t border-line">
          <div className="max-w-[1320px] mx-auto px-6 lg:px-10 py-24 grid lg:grid-cols-[1.3fr_1fr] gap-12 items-center">
            <div>
              <h2 className={`${mono} font-bold text-4xl lg:text-5xl leading-tight tracking-tight`}>{c.closing.title}</h2>
              <p className="mt-6 text-lg text-stone">{c.closing.sub}</p>
            </div>
            <div className={`${box} p-8`}>
              <ul className="space-y-3">
                {c.closing.checklist.map((x) => (
                  <li key={x} className="flex gap-3"><span className="text-rust">✓</span>{x}</li>
                ))}
              </ul>
              <AuthLink id="cta-bottom" className={`${btnPrimary} w-full mt-8`}>{c.primaryCta} →</AuthLink>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
