/**
 * Feature flags (read from .env at boot).
 *
 * ROUNDS_ENABLED=true  → round pipelines: promote/demote students into Round 2, 3…
 *                        (teacher + student UI). Anything else = off.
 * The frontend has its own switch: NEXT_PUBLIC_ROUNDS_ENABLED in frontend/.env.
 */
export const ROUNDS_ENABLED = String(process.env.ROUNDS_ENABLED || "").toLowerCase() === "true";

/** Mongo filter: when rounds are off, Round 2+ classes are hidden from students. */
export const roundsVisibleFilter = () => (ROUNDS_ENABLED ? {} : { round: { $not: { $gt: 1 } } });
