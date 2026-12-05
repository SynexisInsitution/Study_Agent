/**
 * AI token usage from Langfuse (Metrics API v2, Langfuse server v4+ / Cloud).
 *
 * Traces are tagged with the user's email as userId (see middleware/authMiddleware.js).
 * v2 can't group by userId, so we query each email separately (filtered, by day),
 * cache the result, and add people up per class / teacher.
 *
 * Needs LANGFUSE_PUBLIC_KEY + LANGFUSE_SECRET_KEY (and LANGFUSE_BASE_URL for non-EU-cloud hosts).
 */
const BASE = (process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_BASEURL || process.env.LANGFUSE_HOST || "https://cloud.langfuse.com").replace(/\/$/, "");
const CACHE_MS = 10 * 60_000;
const MAX_USERS = 300;   // per request; beyond this totals are marked partial
const CONCURRENCY = 6;
const cache = new Map(); // `${email}|${from}|${to}` → { at, rows }

export const tokenUsageConfigured = () => !!(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);

async function queryUser(email, from, to, wsTag = null) {
  const key = `${email}|${wsTag || "*"}|${from.toISOString().slice(0, 10)}|${to.toISOString().slice(0, 13)}`;
  const hit = cache.get(key);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.rows;

  const query = {
    view: "observations",
    metrics: [
      { measure: "totalTokens", aggregation: "sum" },
      { measure: "inputTokens", aggregation: "sum" },
      { measure: "outputTokens", aggregation: "sum" },
      { measure: "totalCost", aggregation: "sum" },
    ],
    dimensions: [],
    timeDimension: { granularity: "day" },
    filters: [
      { column: "userId", operator: "=", value: email, type: "string" },
      ...(wsTag ? [{ column: "tags", operator: "any of", value: [wsTag], type: "arrayOptions" }] : []),
    ],
    fromTimestamp: from.toISOString(),
    toTimestamp: to.toISOString(),
  };
  const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString("base64");
  const res = await fetch(`${BASE}/api/public/v2/metrics?query=${encodeURIComponent(JSON.stringify(query))}`, {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Langfuse ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const rows = (body.data || []).map((r) => ({
    date: String(r.time_dimension || "").slice(0, 10),
    tokens: Number(r.sum_totalTokens) || 0,
    input: Number(r.sum_inputTokens) || 0,
    output: Number(r.sum_outputTokens) || 0,
    cost: Number(r.sum_totalCost) || 0,
  })).filter((r) => r.date);
  cache.set(key, { at: Date.now(), rows });
  return rows;
}

/**
 * Daily token rows per email.
 * @returns {{ available, reason?, partial, byEmail: Map<email, rows[]> }}
 */
export async function tokensFor(emails, from, to, { workspaceEmails = [], workspaceId } = {}) {
  const wsTag = workspaceId === undefined ? null : `ws:${workspaceId || "personal"}`;
  const wsSet = new Set(workspaceEmails.filter(Boolean).map((e) => e.toLowerCase()));
  let scopedOk = true;
  const list = [...new Set(emails.filter(Boolean).map((e) => e.toLowerCase()))];
  if (!tokenUsageConfigured()) return { available: false, reason: "not_configured", partial: false, byEmail: new Map() };
  const take = list.slice(0, MAX_USERS);
  const byEmail = new Map();
  let failed = 0;
  let lastError = null;
  for (let i = 0; i < take.length; i += CONCURRENCY) {
    await Promise.all(take.slice(i, i + CONCURRENCY).map(async (email) => {
      try {
        if (wsTag && wsSet.has(email) && scopedOk) {
          try { byEmail.set(email, await queryUser(email, from, to, wsTag)); return; }
          catch (e) { scopedOk = false; console.warn("[tokens] workspace filter not supported, using all workspaces:", e.message); }
        }
        byEmail.set(email, await queryUser(email, from, to));
      }
      catch (e) { failed++; lastError = e.message; }
    }));
  }
  if (failed && failed === take.length) {
    console.warn("[tokens] Langfuse query failed:", lastError);
    return { available: false, reason: "error", error: lastError, partial: false, byEmail };
  }
  return { available: true, partial: list.length > MAX_USERS || failed > 0, workspaceScoped: !!wsTag && scopedOk, byEmail };
}

export const sumRows = (rows = []) => rows.reduce((a, r) => ({ tokens: a.tokens + r.tokens, input: a.input + r.input, output: a.output + r.output, cost: a.cost + r.cost }), { tokens: 0, input: 0, output: 0, cost: 0 });
