/**
 * Shared Redis client.
 *
 * Reads the connection from env REDIS (or REDIS_URL). Accepts either a plain
 * URL ("redis://user:pass@host:port") or a pasted "redis-cli -u <url>" command.
 * Loaded optionally: if the `redis` package isn't installed or the server is
 * unreachable, getRedis() returns null and callers fall back to in-memory LRU.
 */
let client = null;
let connecting = null;

function redisUrl() {
  const raw = process.env.REDIS || process.env.REDIS_URL || "";
  const m = raw.match(/rediss?:\/\/\S+/);
  return m ? m[0] : null;
}

export async function getRedis() {
  if (client?.isReady) return client;
  if (connecting) return connecting;
  const url = redisUrl();
  if (!url) return null;

  connecting = (async () => {
    try {
      const { createClient } = await import("redis");
      const c = createClient({
        url,
        socket: {
          connectTimeout: 5000,
          // retry with backoff, capped at 5s
          reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
        },
      });
      c.on("error", (e) => console.error("[redis] error:", e.message));
      c.on("ready", () => console.log("✅ [redis] connected"));
      await c.connect();
      client = c;
      return c;
    } catch (e) {
      console.warn(`[redis] unavailable, using in-memory LRU: ${e.message}`);
      return null;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

/** Returns the client only if it's connected right now (never waits). */
export const redisIfReady = () => (client?.isReady ? client : null);
