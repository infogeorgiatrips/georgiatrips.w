import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { readConfig } from "../../../lib/ai/config.ts";
import { answer, MAX_MESSAGE_CHARS } from "../../../lib/ai/orchestrator.ts";
import { readJsonBody, RequestError } from "../../../lib/server/requestGuards";
import { acquireLock, countAndCheck, firstSeen, releaseLock } from "../../../lib/server/distributedRateLimit";
import { isCrossSiteRequest, logSecurityEvent } from "../../../lib/security";

// POST /api/assistant/chat  { sessionId, message, locale? }
//
// Unless AI_PUBLIC_CHAT=1 is set in Vercel, only a signed-in admin can use it
// (the admin panel's test chat): the site has no chat window for visitors.
//
// Every reply is a paid / quota-limited model call, so before one is made:
//   proxy.js       bot user agents, JSON content type, 16 KB Content-Length,
//                  per-IP limits (in-memory + Upstash: 10/min, 150/day);
//   here           same-site browsers only, the body read with a hard 16 KB
//                  cap (also without Content-Length), per-session limits,
//                  one reply at a time per session, no identical message
//                  twice in a row, and a whole-site daily budget for the
//                  public chat (AI_DAILY_LIMIT, default 1500 replies).
// None of these read or write Firestore; they use Upstash Redis when it is
// configured and this instance's memory otherwise.

export const maxDuration = 30;

const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/;
const LOCALES = new Set(["ka", "en", "ru", "tr", "ar"]);
const MAX_BODY_BYTES = 16 * 1024;

// A long, real conversation is 20-40 messages; these leave plenty of room.
const SESSION_PER_HOUR = 40;
const SESSION_PER_DAY = 120;
const DUPLICATE_WINDOW_S = 20;
// Longer than the route can run (maxDuration), so a crashed reply frees it.
const SESSION_LOCK_S = 35;

function dailyLimit() {
  const n = Number.parseInt(process.env.AI_DAILY_LIMIT || "", 10);
  return Number.isFinite(n) && n > 0 ? n : 1500;
}

const refuse = (status: number, error: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request) {
  const config = readConfig();
  let isAdmin = false;
  if (request.headers.get("authorization")) {
    const auth = (await requireAdmin(request)) as { error?: string; status?: number };
    if (auth?.error) return refuse(auth.status || 401, auth.error);
    isAdmin = true;
  }
  if (!config.enabled && !isAdmin) return refuse(404, "not_found");

  // Browsers on other sites may not spend this site's AI quota.
  if (!isAdmin && isCrossSiteRequest(request)) {
    logSecurityEvent("ai_cross_site", request, { origin: request.headers.get("origin")?.slice(0, 120) });
    return refuse(403, "forbidden");
  }

  let body: Record<string, unknown> | null;
  try {
    body = (await readJsonBody(request, MAX_BODY_BYTES)) as Record<string, unknown> | null;
  } catch (err) {
    if (!(err instanceof RequestError)) throw err;
    logSecurityEvent("ai_invalid_request", request, { code: err.code });
    return refuse(err.status, err.code);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse(400, "invalid_body");

  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const locale = LOCALES.has(String(body.locale)) ? String(body.locale) : "";
  if (!SESSION_ID.test(sessionId)) return refuse(400, "bad_session");
  if (!message) return refuse(400, "empty_message");
  if (message.length > MAX_MESSAGE_CHARS) return refuse(413, "message_too_long", { max: MAX_MESSAGE_CHARS });

  const storedSession = isAdmin ? `admin-${sessionId}`.slice(0, 64) : sessionId;

  if (!isAdmin) {
    // Per session: an IP-rotating script still cannot run one chat forever.
    for (const [suffix, max, windowS] of [["1h", SESSION_PER_HOUR, 3600], ["1d", SESSION_PER_DAY, 86400]] as const) {
      const res = await countAndCheck(`ai:session:${suffix}:${sessionId}`, max, windowS);
      if (res.limited) {
        logSecurityEvent("ai_session_limited", request, { window: suffix });
        return refuse(429, "rate_limited", { retryAfter: res.retryAfter }, { "Retry-After": String(res.retryAfter) });
      }
    }
    // The same message again within seconds is a double click or a script.
    const hash = crypto.createHash("sha256").update(`${sessionId}\n${message.toLowerCase()}`).digest("hex").slice(0, 32);
    if (!(await firstSeen(`ai:msg:${hash}`, DUPLICATE_WINDOW_S))) {
      logSecurityEvent("ai_duplicate_message", request);
      return refuse(409, "duplicate_message");
    }
  }

  // One reply at a time per session: parallel requests would each cost a model call.
  const lockKey = `ai:busy:${storedSession}`;
  if (!(await acquireLock(lockKey, SESSION_LOCK_S))) return refuse(429, "busy", { retryAfter: 5 }, { "Retry-After": "5" });

  try {
    if (!isAdmin) {
      // Whole-site budget: whatever slipped past the other limits stops here.
      const day = new Date().toISOString().slice(0, 10);
      const budget = await countAndCheck(`ai:day:${day}`, dailyLimit(), 86400);
      if (budget.limited) {
        if (budget.count === dailyLimit() + 1) console.error("[ai] daily AI budget reached; public chat paused until tomorrow (UTC)");
        return refuse(503, "assistant_unavailable", { retryAfter: budget.retryAfter });
      }
    }

    const out = await answer({ sessionId: storedSession, message, locale, channel: isAdmin ? "admin_test" : "web" });
    const { meta, ...publicPart } = out;
    return NextResponse.json(isAdmin ? out : publicPart, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/assistant/chat]", (err as Error)?.message || err);
    return refuse(500, "assistant_failed");
  } finally {
    await releaseLock(lockKey);
  }
}
