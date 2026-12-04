import { getRedis, redisIfReady } from "./redis.js";

/**
 * In-memory LRU cache with per-entry TTL.
 * Map keeps insertion order: on a hit we delete + re-insert (most recent);
 * when over `max` we evict the first key (least recently used). O(1) ops.
 */
export function createLRU({ max = 1000, ttlMs = 60_000, name = "cache" } = {}) {
  const map = new Map(); // key -> { value, expiresAt }
  let hits = 0, misses = 0, evictions = 0;

  function getSync(key) {
    const entry = map.get(key);
    if (!entry) { misses++; return undefined; }
    if (entry.expiresAt <= Date.now()) { map.delete(key); misses++; return undefined; }
    map.delete(key);
    map.set(key, entry);
    hits++;
    return entry.value;
  }

  function setSync(key, value, ttl = ttlMs) {
    if (map.has(key)) map.delete(key);
    map.set(key, { value, expiresAt: Date.now() + ttl });
    while (map.size > max) { map.delete(map.keys().next().value); evictions++; }
  }

  return {
    name,
    get: async (key) => getSync(key),
    set: async (key, value, ttl) => setSync(key, value, ttl),
    del: async (key) => { map.delete(key); },
    clear: async () => { map.clear(); },
    getSync,
    setSync,
    stats: () => ({ name, backend: "lru", size: map.size, max, hits, misses, evictions }),
  };
}

/**
 * Two-level cache: L1 = in-process LRU (short TTL), L2 = Redis (shared).
 *
 *   get(key):  L1 hit → return
 *              L1 miss → Redis hit → copy into L1 → return
 *              Redis miss → undefined (caller loads from DB, see remember())
 *   set(key):  write to L1 and Redis
 *   del(key):  delete from L1 + Redis, and broadcast so every other server
 *              drops the key from its own L1 too (Redis pub/sub)
 *
 * If Redis is down, L1 alone is used, so the cache never breaks a request.
 */
const INVALIDATE_CHANNEL = "sa:cache:invalidate";
const registry = new Map(); // cache name -> L1 LRU (for pub/sub invalidation)
const SERVER_ID = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

export function createCache({ max = 1000, ttlMs = 60_000, l1TtlMs = 5_000, name = "cache" } = {}) {
  const l1 = createLRU({ max, ttlMs: l1TtlMs, name });
  registry.set(name, l1);
  const k = (key) => `sa:${name}:${key}`;
  let l1Hits = 0, l2Hits = 0, misses = 0, errors = 0;

  return {
    name,
    async get(key) {
      // ① L1: in-process LRU
      const local = l1.getSync(key);
      if (local !== undefined) { l1Hits++; return local; }

      // ② L2: Redis
      const r = redisIfReady();
      if (!r) { misses++; return undefined; }
      try {
        const raw = await r.get(k(key));
        if (raw == null) { misses++; return undefined; } // ③ miss → caller hits DB
        const value = JSON.parse(raw);
        l1.setSync(key, value); // warm L1 for the next request
        l2Hits++;
        return value;
      } catch { errors++; misses++; return undefined; }
    },
    async set(key, value, ttl = ttlMs) {
      l1.setSync(key, value, Math.min(ttl, l1TtlMs));
      const r = redisIfReady();
      if (r) await r.set(k(key), JSON.stringify(value), { PX: ttl }).catch(() => { errors++; });
    },
    async del(key) {
      l1.del(key);
      const r = redisIfReady();
      if (!r) return;
      await r.del(k(key)).catch(() => { errors++; });
      // tell other servers to drop it from their L1
      await r.publish(INVALIDATE_CHANNEL, JSON.stringify({ from: SERVER_ID, name, key })).catch(() => {});
    },
    async clear() {
      l1.clear();
      const r = redisIfReady();
      if (!r) return;
      for await (const batch of r.scanIterator({ MATCH: `sa:${name}:*`, COUNT: 500 })) {
        const keys = Array.isArray(batch) ? batch : [batch];
        if (keys.length) await r.del(keys).catch(() => {});
      }
      await r.publish(INVALIDATE_CHANNEL, JSON.stringify({ from: SERVER_ID, name, key: "*" })).catch(() => {});
    },
    stats: () => ({ name, backend: redisIfReady() ? "lru+redis" : "lru", l1Hits, l2Hits, misses, errors, l1: l1.stats() }),
  };
}

/** Listen for invalidations from other servers and drop those keys from our L1. */
async function subscribeInvalidations() {
  const r = await getRedis();
  if (!r) return;
  try {
    const sub = r.duplicate(); // pub/sub needs its own connection
    sub.on("error", (e) => console.error("[redis:sub] error:", e.message));
    await sub.connect();
    await sub.subscribe(INVALIDATE_CHANNEL, (msg) => {
      try {
        const { from, name, key } = JSON.parse(msg);
        if (from === SERVER_ID) return;
        const l1 = registry.get(name);
        if (!l1) return;
        if (key === "*") l1.clear(); else l1.del(key);
      } catch { /* ignore bad message */ }
    });
  } catch (e) {
    console.warn("[redis] invalidation subscribe failed:", e.message);
  }
}

/** Cache-aside helper: return cached value or compute, store and return it. */
export async function remember(cache, key, compute, ttl) {
  const cached = await cache.get(key);
  if (cached !== undefined) return cached;
  const value = await compute();
  if (value !== undefined && value !== null) await cache.set(key, value, ttl);
  return value;
}

// ── Shared caches (Redis when connected, LRU otherwise) ──────────────────
export const userCache = createCache({ name: "users", max: 10_000, ttlMs: 60_000 });
export const chatContextCache = createCache({ name: "chat-global-context", max: 5_000, ttlMs: 60_000 });
export const responseCache = createCache({ name: "responses", max: 20_000, ttlMs: 30_000 });

// Connect at boot (non-blocking) and start listening for cross-server invalidations.
subscribeInvalidations();
