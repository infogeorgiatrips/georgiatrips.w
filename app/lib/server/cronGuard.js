// Shared checks for the /api/cron/* endpoints. proxy.js does not run on them
// (their callers are GitHub Actions, Vercel Cron and Google, not browsers), so
// each endpoint decides for itself who may make it do work.
import { timingSafeEqual } from "node:crypto";
import { claimOnce } from "./distributedRateLimit";

// True for "Authorization: Bearer <CRON_SECRET>" (constant-time compare).
export function hasCronSecret(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Calls without the secret do real work at most once per `seconds`, for the
// whole site (Upstash when configured) and for this instance (always), so
// someone calling an open cron URL in a loop costs one cheap invocation each
// and no database reads, Meta API calls or AI requests.
const lastRun = new Map();
export async function openCronRunAllowed(name, seconds) {
  const now = Date.now();
  if (now - (lastRun.get(name) || 0) < seconds * 1000) return false;
  lastRun.set(name, now);
  return claimOnce(`cron:${name}:${Math.floor(now / (seconds * 1000))}`, seconds + 5);
}

// Tests only.
export function __resetCronGuard() {
  lastRun.clear();
}
