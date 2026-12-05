/**
 * Frontend feature flags. NEXT_PUBLIC_* values are baked in at build time,
 * so restart `next dev` / rebuild after changing them.
 *
 * NEXT_PUBLIC_ROUNDS_ENABLED=true → round pipelines UI (promote/demote, pipeline strip,
 * "Your rounds"). Keep it in sync with ROUNDS_ENABLED in Backend/.env.
 */
export const ROUNDS_ENABLED = String(process.env.NEXT_PUBLIC_ROUNDS_ENABLED || "").toLowerCase() === "true";
