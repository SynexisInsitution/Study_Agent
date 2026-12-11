import { responseCache } from "../services/cache.js";

/**
 * Short per-user cache for heavy GET endpoints (dashboards), stored in the
 * shared LRU. Key = user + full URL, so filters/pages get their own entry.
 * Only 200 JSON responses are cached. Send `Cache-Control: no-cache` to bypass.
 */
export function cacheJson(ttlMs) {
  return async (req, res, next) => {
    if (req.method !== "GET" || req.headers["cache-control"] === "no-cache") return next();
    // Suggested by Claude: workspace is part of the key, so Personal and institution never share a cached dashboard
    const key = `${req.user?.userId || "anon"}:${req.headers["x-workspace"] || "-"}:${req.originalUrl}`;
    const hit = await responseCache.get(key);
    if (hit !== undefined) {
      res.setHeader("X-Cache", "HIT");
      return res.json(hit);
    }
    const json = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 200) responseCache.set(key, body, ttlMs);
      res.setHeader("X-Cache", "MISS");
      return json(body);
    };
    next();
  };
}
