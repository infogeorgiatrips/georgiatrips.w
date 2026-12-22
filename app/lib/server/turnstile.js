// Server-side Cloudflare Turnstile check (Siteverify). The browser only ever
// gets a token; this decides.
//
// Environment (server):
//   TURNSTILE_SECRET     widget secret. Unset → the check is off (site works
//                        exactly as before), so deploying this code changes
//                        nothing until the widget exists.
//   TURNSTILE_MODE       "enforce" (default once a secret is set) or "monitor":
//                        verify and log, but let failures through. Use monitor
//                        for the first days to confirm real customers pass.
//   TURNSTILE_HOSTNAMES  comma-separated hostnames the token must come from.
//                        Default: www.georgiatrips.ge,georgiatrips.ge. Never
//                        put localhost in the production value.
// Browser: NEXT_PUBLIC_TURNSTILE_SITE_KEY (app/lib/turnstileClient.js).
import crypto from "node:crypto";
import { claimOnce } from "./distributedRateLimit";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TOKEN_MAX_AGE_MS = 5 * 60 * 1000; // Turnstile tokens live 300 s.
const DEFAULT_HOSTNAMES = "www.georgiatrips.ge,georgiatrips.ge";

function secret() {
  const value = process.env.TURNSTILE_SECRET || "";
  // "KEY=VALUE"-style placeholders from a broken env import mean "not set".
  return value && !value.includes("=") ? value : "";
}

export function turnstileMode() {
  if (!secret()) return "off";
  return process.env.TURNSTILE_MODE === "monitor" ? "monitor" : "enforce";
}

function expectedHostnames() {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES || DEFAULT_HOSTNAMES)
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

// In-instance replay guard, on top of Siteverify's own single-use rule and
// the shared Redis marker.
const seenTokens = new Map();
function seenLocally(hash) {
  const now = Date.now();
  for (const [key, at] of seenTokens) if (now - at > TOKEN_MAX_AGE_MS) seenTokens.delete(key);
  if (seenTokens.has(hash)) return true;
  if (seenTokens.size < 5000) seenTokens.set(hash, now);
  return false;
}

/**
 * @param {{ token: unknown, action: string, ip?: string }} input
 * @returns {Promise<{ ok: boolean, mode: "off"|"monitor"|"enforce", reason?: string }>}
 *   ok is false only in enforce mode; in monitor mode a failure is reported
 *   in `reason` with ok: true.
 */
export async function verifyTurnstile({ token, action, ip }) {
  const mode = turnstileMode();
  if (mode === "off") return { ok: true, mode };

  const reason = await check({ token, action, ip });
  if (!reason) return { ok: true, mode };
  return { ok: mode === "monitor", mode, reason };
}

async function check({ token, action, ip }) {
  if (typeof token !== "string" || token.length === 0) return "missing_token";
  if (token.length > 2048) return "invalid_token";

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  if (seenLocally(hash)) return "replayed_token";

  let result;
  try {
    const body = new URLSearchParams({ secret: secret(), response: token, idempotency_key: crypto.randomUUID() });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`siteverify HTTP ${res.status}`);
    result = await res.json();
  } catch (err) {
    // Fail closed: an unverifiable token is not a verified one.
    console.error("[turnstile] siteverify unreachable:", err?.message || err);
    return "siteverify_unavailable";
  }

  if (result?.success !== true) {
    const codes = Array.isArray(result?.["error-codes"]) ? result["error-codes"] : [];
    return codes.includes("timeout-or-duplicate") ? "expired_or_replayed" : `rejected:${codes.join("|") || "unknown"}`;
  }
  if (result.action !== action) return "wrong_action";
  if (!expectedHostnames().has(String(result.hostname || "").toLowerCase())) return "wrong_hostname";
  const issuedAt = Date.parse(result.challenge_ts || "");
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > TOKEN_MAX_AGE_MS) return "expired_token";

  // Shared single-use marker across instances (no-op without Upstash).
  if (!(await claimOnce(`turnstile:${hash}`, 600))) return "replayed_token";
  return null;
}
