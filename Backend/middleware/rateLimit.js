import { createLRU } from "../services/cache.js";
import { redisIfReady } from "../services/redis.js";

/**
 * Per-user fixed-window rate limiter.
 * - With Redis: INCR + PEXPIRE on "sa:rl:<name>:<user>" → limits are shared
 *   across all backend instances.
 * - Without Redis (or on error): counters in a bounded local LRU.
 */
export function rateLimit({ windowMs, max, name = "api", message = "Too many requests, please slow down." }) {
  const local = createLRU({ name: `ratelimit:${name}`, max: 100_000, ttlMs: windowMs });

  async function hit(user) {
    const r = redisIfReady();
    if (r) {
      try {
        const key = `sa:rl:${name}:${user}`;
        const [count, ttl] = await r.multi().incr(key).pTTL(key).exec();
        if (Number(ttl) < 0) await r.pExpire(key, windowMs); // first hit in window
        return { count: Number(count), resetAt: Date.now() + (Number(ttl) > 0 ? Number(ttl) : windowMs) };
      } catch { /* fall through to local */ }
    }
    const now = Date.now();
    let h = local.getSync(user);
    if (!h || h.resetAt <= now) { h = { count: 0, resetAt: now + windowMs }; local.setSync(user, h, windowMs); }
    h.count++;
    return h;
  }

  return async (req, res, next) => {
    const { count, resetAt } = await hit(String(req.user?.userId || req.ip));
    res.setHeader("X-RateLimit-Limit", max);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, max - count));
    if (count > max) {
      res.setHeader("Retry-After", Math.ceil((resetAt - Date.now()) / 1000));
      return res.status(429).json({ success: false, message });
    }
    next();
  };
}
