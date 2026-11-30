// Synexis brand: a three-node "spinner" mark. Neutral parts use currentColor so it
// follows light/dark theme; the lead node is always rust.

type MarkProps = { size?: number; className?: string; title?: string };

export function LogoMark({ size = 32, className = "", title }: MarkProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
        <path d="M24 24V8.5" />
        <path d="M24 24 37.4 31.75" />
        <path d="M24 24 10.6 31.75" />
      </g>
      <circle cx="24" cy="24" r="6" className="fill-paper" stroke="currentColor" strokeWidth="3.5" />
      <circle cx="24" cy="8" r="5" className="fill-rust" />
      <circle cx="37.86" cy="32" r="5" fill="currentColor" />
      <circle cx="10.14" cy="32" r="5" fill="currentColor" />
    </svg>
  );
}

/** Mark + wordmark lockup used in nav, footer and auth pages. */
export function Logo({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-char ${className}`}>
      <LogoMark size={size} />
      <span className="font-label font-bold tracking-tight leading-none" style={{ fontSize: size * 0.8 }}>
        SYN<span className="text-rust">EXIS</span>
      </span>
    </span>
  );
}

/** Default loading indicator: the rust highlight hops around the three nodes. */
export function Loader({ size = 40, label = "Loading", className = "" }: { size?: number; label?: string; className?: string }) {
  return (
    <span role="status" aria-label={label} className={`inline-flex text-char ${className}`}>
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden>
        <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
          <path d="M24 24V8.5" />
          <path d="M24 24 37.4 31.75" />
          <path d="M24 24 10.6 31.75" />
        </g>
        <circle cx="24" cy="24" r="6" className="fill-paper" stroke="currentColor" strokeWidth="3.5" />
        <g>
          <circle className="syn-node" cx="24" cy="8" r="5" fill="currentColor" />
          <circle className="syn-node" cx="37.86" cy="32" r="5" fill="currentColor" />
          <circle className="syn-node" cx="10.14" cy="32" r="5" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

/** Full-screen loader for route transitions / page boots. */
export function PageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="min-h-[60vh] w-full flex flex-col items-center justify-center gap-5">
      <Loader size={48} label={label} />
      <span className="font-label text-xs uppercase tracking-[0.3em] text-stone">{label}</span>
    </div>
  );
}
