// Shared (cross-instance) rate limits for the endpoints where abuse costs
// something: bookings (Telegram alerts to the team), booking lookups (guessing
// IDs), the AI chat (model quota), uploads (Cloudinary quota), translation.
//
// Backed by Upstash Redis (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
// Without those variables, or when Redis is slow or down, every check passes
// and the per-instance in-memory limits in proxy.js still apply: a Redis
// outage must never stop customers from booking.
//
// Only these few endpoints use Redis. The busy ones (place search as you
// type) stay on the in-memory limiter, so the Upstash free tier
// (500K commands/month) is not spent on keystrokes.
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const MINUTE = 60;

// Every rule must pass. Windows are per client IP.
export const DISTRIBUTED_POLICIES = {
  // A real customer books once or twice; a family maybe a few times.
  "/api/bookings/create": [
    { name: "10m", max: 5, window: "10 m" },
    { name: "1d", max: 20, window: "1 d" },
  ],
  // Guessing coupon codes.
  "/api/coupons/check": [{ name: "10m", max: 100, window: "10 m" }],
  // The success page polls the status a few times.
  "/api/bookings/status": [{ name: "10m", max: 40, window: "10 m" }],
  "/api/assistant/chat": [
    { name: "1m", max: 10, window: "1 m" },
    { name: "1d", max: 150, window: "1 d" },
  ],
  "/api/pricing-form": [{ name: "10m", max: 600, window: "10 m" }],
  // Admins upload whole galleries; community users a photo or two.
  "/api/upload": [{ name: "1h", max: 150, window: "1 h" }],
  "/api/translate": [{ name: "1h", max: 600, window: "1 h" }],
};

const url = process.env.UPSTASH_REDIS_REST_URL || "";
const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
// Placeholders like "KEY=VALUE" (a past bad env import) must not count.
const configured = /^https:\/\//.test(url) && token.length > 20;

let limiters = null;
function getLimiters() {
  if (!configured) return null;
  if (limiters) return limiters;
  const redis = new Redis({ url, token, retry: { retries: 1 } });
  limiters = {};
  for (const [path, rules] of Object.entries(DISTRIBUTED_POLICIES)) {
    limiters[path] = rules.map((rule) => ({
      rule,
      limiter: new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(rule.max, rule.window),
        prefix: `gt:rl:${path}:${rule.name}`,
        // Keeps already-blocked IPs out of Redis entirely (no command spent).
        ephemeralCache: new Map(),
        // Fail open after 800 ms: a slow Redis must not slow bookings down.
        timeout: 800,
        analytics: false,
      }),
    }));
  }
  return limiters;
}

/**
 * @returns {Promise<{limited: boolean, retryAfter?: number, limit?: number, rule?: string}>}
 */
export async function checkDistributedRateLimit(pathname, ip) {
  const all = getLimiters();
  const rules = all?.[pathname];
  if (!rules || !ip || ip === "unknown") return { limited: false };
  try {
    // In parallel, so a slow Redis costs one timeout, not one per rule.
    const results = await Promise.all(rules.map(({ limiter }) => limiter.limit(ip)));
    const index = results.findIndex((res) => !res.success);
    if (index >= 0) {
      const res = results[index];
      return {
        limited: true,
        limit: res.limit,
        rule: rules[index].rule.name,
        retryAfter: Math.max(1, Math.ceil((res.reset - Date.now()) / 1000)),
      };
    }
  } catch (err) {
    console.warn("[rate-limit] Upstash unavailable, allowing request:", err?.message || err);
  }
  return { limited: false };
}

// Single-use marker (SET NX with expiry). Returns true the first time a key
// is seen, false on a repeat; true when Redis is not configured or fails.
let markerRedis = null;
function redisClient() {
  if (!configured) return null;
  markerRedis ||= new Redis({ url, token, retry: { retries: 1 } });
  return markerRedis;
}

// Every Redis call here gives up after 800 ms and fails open.
function withTimeout(promise) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve("TIMEOUT"), 800))]);
}

export async function claimOnce(key, ttlSeconds) {
  if (!configured) return true;
  try {
    const res = await withTimeout(redisClient().set(`gt:once:${key}`, "1", { nx: true, ex: ttlSeconds }));
    return res !== null; // null = key already existed
  } catch (err) {
    console.warn("[rate-limit] Upstash claimOnce failed, allowing:", err?.message || err);
    return true;
  }
}

// ── Per-instance fallbacks ─────────────────────────────────────────────
// Without Redis the helpers below still work inside one server instance, so a
// script hammering one warm instance is still slowed down.
const localMarks = new Map(); // key -> expiresAt
function localClaim(key, ttlSeconds) {
  const now = Date.now();
  if (localMarks.size > 5000) for (const [k, at] of localMarks) if (at < now) localMarks.delete(k);
  const at = localMarks.get(key);
  if (at && at > now) return false;
  if (localMarks.size < 10000) localMarks.set(key, now + ttlSeconds * 1000);
  return true;
}

const localCounters = new Map(); // key -> { count, resetAt }
function localCount(key, windowSeconds) {
  const now = Date.now();
  if (localCounters.size > 5000) for (const [k, v] of localCounters) if (v.resetAt < now) localCounters.delete(k);
  const entry = localCounters.get(key);
  if (!entry || entry.resetAt < now) {
    localCounters.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { count: 1, resetAt: now + windowSeconds * 1000 };
  }
  entry.count += 1;
  return entry;
}

/**
 * Short lock (e.g. "one AI reply per chat session at a time"). Returns true
 * when the caller got the lock. Checked in this instance first, then in
 * Redis, so two instances cannot both hold it.
 */
export async function acquireLock(key, ttlSeconds) {
  if (!localClaim(`lock:${key}`, ttlSeconds)) return false;
  if (!configured) return true;
  try {
    const res = await withTimeout(redisClient().set(`gt:lock:${key}`, "1", { nx: true, ex: ttlSeconds }));
    if (res === null) {
      localMarks.delete(`lock:${key}`);
      return false;
    }
  } catch (err) {
    console.warn("[rate-limit] Upstash lock failed, allowing:", err?.message || err);
  }
  return true;
}

export async function releaseLock(key) {
  localMarks.delete(`lock:${key}`);
  if (!configured) return;
  try {
    await withTimeout(redisClient().del(`gt:lock:${key}`));
  } catch (_) {}
}

/**
 * True the first time `key` is seen within `ttlSeconds` (duplicate-request
 * guard). Uses this instance's memory and, when configured, Redis.
 */
export async function firstSeen(key, ttlSeconds) {
  if (!localClaim(`seen:${key}`, ttlSeconds)) return false;
  return claimOnce(`seen:${key}`, ttlSeconds);
}

/**
 * Fixed-window counter for any key (per chat session, a whole-site daily AI
 * budget, ...). One Redis command per call; in-memory without Redis.
 * @returns {Promise<{limited: boolean, count: number, retryAfter: number}>}
 */
export async function countAndCheck(key, max, windowSeconds) {
  const local = localCount(key, windowSeconds);
  let count = local.count;
  const resetAt = local.resetAt;
  if (configured) {
    try {
      const redis = redisClient();
      // The window number is part of the key, so a counter whose expiry was
      // never set (a timeout) still stops counting when its window ends.
      const windowMs = windowSeconds * 1000;
      const redisKey = `gt:cnt:${key}:${Math.floor(Date.now() / windowMs)}`;
      const res = await withTimeout(redis.incr(redisKey));
      if (typeof res === "number") {
        count = Math.max(count, res);
        // Cleanup only; the first hit of a window sets it (once per window).
        if (res === 1) await withTimeout(redis.expire(redisKey, windowSeconds + 60));
      }
    } catch (err) {
      console.warn("[rate-limit] Upstash counter failed, using instance count:", err?.message || err);
    }
  }
  return {
    limited: count > max,
    count,
    retryAfter: Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)),
  };
}

// A small value kept for a short time across instances (e.g. the booking
// answer, so a double-submitted form that lands on another instance gets the
// same booking back instead of creating a second one). Null without Redis.
export async function recallShared(key) {
  if (!configured) return null;
  try {
    const value = await withTimeout(redisClient().get(`gt:val:${key}`));
    return value && value !== "TIMEOUT" ? value : null;
  } catch (_) {
    return null;
  }
}

export async function rememberShared(key, value, ttlSeconds) {
  if (!configured) return;
  try {
    await withTimeout(redisClient().set(`gt:val:${key}`, value, { ex: ttlSeconds }));
  } catch (_) {}
}

// Tests only.
export function __resetLocalGuards() {
  localMarks.clear();
  localCounters.clear();
}
