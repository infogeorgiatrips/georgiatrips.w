// Route handlers called directly, without Upstash, Firebase Admin or AI keys:
// every network call is stubbed to fail, so nothing leaves this machine. The
// AI orchestrator and the offer sender are replaced by stubs (they need a
// database and model keys); what is tested is the route's own guarding.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "FIREBASE_ADMIN_CLIENT_EMAIL", "FIREBASE_ADMIN_PRIVATE_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "DATABASE_URL", "CRON_SECRET"]) {
  delete process.env[key];
}
globalThis.fetch = async () => new Response(JSON.stringify({ error: "offline in tests" }), { status: 400 });

let aiCalls = 0;
mock.module(new URL("../../app/lib/ai/orchestrator.ts", import.meta.url).href, {
  exports: {
    MAX_MESSAGE_CHARS: 1000,
    answer: async () => {
      aiCalls++;
      return { reply: "ok", language: "en", meta: { provider: "stub" } };
    },
  },
});
let offerRuns = 0;
let gmailLooks = 0;
mock.module(new URL("../../app/lib/server/mailReader.js", import.meta.url).href, {
  exports: { importNewGetYourGuide: async () => (gmailLooks++, { created: 0, booked: new Set() }) },
});
mock.module(new URL("../../app/lib/server/inboxAi.js", import.meta.url).href, {
  exports: { sendDueOffers: async () => ({ sent: 0, run: ++offerRuns }) },
});

const { __resetLocalGuards } = await import("../../app/lib/server/distributedRateLimit.js");
const { __resetCronGuard } = await import("../../app/lib/server/cronGuard.js");
const chat = await import("../../app/api/assistant/chat/route.ts");
const offers = await import("../../app/api/cron/offers/route.js");
const translate = await import("../../app/api/translate/route.js");

beforeEach(() => {
  __resetLocalGuards();
  __resetCronGuard();
  process.env.AI_PUBLIC_CHAT = "1";
  delete process.env.AI_DAILY_LIMIT;
});

const SITE = "https://www.georgiatrips.ge";
let n = 0;
const sid = () => `testsession${String(++n).padStart(8, "0")}`;

function chatReq(body, headers = {}) {
  return new Request(`${SITE}/api/assistant/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "www.georgiatrips.ge", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("chat: closed to the public until AI_PUBLIC_CHAT=1", async () => {
  delete process.env.AI_PUBLIC_CHAT;
  const res = await chat.POST(chatReq({ sessionId: sid(), message: "hi" }));
  assert.equal(res.status, 404);
});

test("chat: a forged admin token is refused (401), not treated as public", async () => {
  const res = await chat.POST(chatReq({ sessionId: sid(), message: "hi" }, { authorization: "Bearer forged.token.value" }));
  assert.equal(res.status, 401);
});

test("chat: other sites' browsers cannot use it", async () => {
  const res = await chat.POST(chatReq({ sessionId: sid(), message: "hi" }, { origin: "https://evil.example" }));
  assert.equal(res.status, 403);
});

test("chat: invalid payloads are refused before any AI call", async () => {
  const before = aiCalls;
  assert.equal((await chat.POST(chatReq("{broken"))).status, 400);
  assert.equal((await chat.POST(chatReq([1, 2]))).status, 400);
  assert.equal((await chat.POST(chatReq({ sessionId: "short", message: "hi" }))).status, 400);
  assert.equal((await chat.POST(chatReq({ sessionId: sid(), message: { $ne: 1 } }))).status, 400);
  assert.equal((await chat.POST(chatReq({ sessionId: sid(), message: "x".repeat(1001) }))).status, 413);
  assert.equal((await chat.POST(chatReq({ sessionId: sid(), message: "x".repeat(20_000) }))).status, 413);
  const plain = new Request(`${SITE}/api/assistant/chat`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
  assert.equal((await chat.POST(plain)).status, 415);
  assert.equal(aiCalls, before, "no AI call for a refused request");
});

test("chat: the same message twice in a row is refused (409)", async () => {
  const s = sid();
  const first = await chat.POST(chatReq({ sessionId: s, message: "How much is a transfer to Tbilisi?" }));
  assert.equal(first.status, 200);
  const again = await chat.POST(chatReq({ sessionId: s, message: "How much is a transfer to Tbilisi?" }));
  assert.equal(again.status, 409);
});

test("chat: one reply at a time per session", async () => {
  const { acquireLock } = await import("../../app/lib/server/distributedRateLimit.js");
  const s = sid();
  await acquireLock(`ai:busy:${s}`, 30);
  const res = await chat.POST(chatReq({ sessionId: s, message: "hello there, a question" }));
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "busy");
});

test("chat: per-session limit (40 an hour) even from many IPs", async () => {
  const s = sid();
  let limitedAt = 0;
  for (let i = 1; i <= 41 && !limitedAt; i++) {
    const res = await chat.POST(chatReq({ sessionId: s, message: `question number ${i}` }));
    if (res.status === 429) limitedAt = i;
  }
  assert.equal(limitedAt, 41);
});

test("chat: whole-site daily budget stops the public chat (503)", async () => {
  process.env.AI_DAILY_LIMIT = "2";
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await chat.POST(chatReq({ sessionId: sid(), message: `budget ${i}` }))).status);
  assert.deepEqual(statuses, [200, 200, 503]);
});

test("chat: replies do not expose internal meta to the public", async () => {
  const res = await chat.POST(chatReq({ sessionId: sid(), message: "Tell me about Batumi tours" }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal("meta" in body, false);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("admin translate API: no token is 401, a forged token is 401", async () => {
  const none = await translate.POST(new Request(`${SITE}/api/translate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
  assert.equal(none.status, 401);
  const tr = await translate.POST(new Request(`${SITE}/api/translate`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer abc.def.ghi" }, body: '{"text":"a","target":"en"}' }));
  assert.equal(tr.status, 401);
});

test("cron: open offers URL does real work at most once a minute", async () => {
  const runsBefore = offerRuns;
  const first = await offers.GET(new Request(`${SITE}/api/cron/offers`));
  assert.notDeepEqual(await first.json(), { skipped: "throttled" });
  for (let i = 0; i < 5; i++) {
    const res = await offers.GET(new Request(`${SITE}/api/cron/offers`));
    assert.deepEqual(await res.json(), { skipped: "throttled" });
  }
  assert.equal(offerRuns - runsBefore, 1);
});

test("cron: with CRON_SECRET the scheduled call is never throttled", async () => {
  process.env.CRON_SECRET = "test-secret-123";
  // Gmail is looked at only for our own scheduler.
  assert.equal(gmailLooks, 0);
  const withSecret = () => new Request(`${SITE}/api/cron/offers`, { headers: { authorization: "Bearer test-secret-123" } });
  for (let i = 0; i < 3; i++) {
    const res = await offers.GET(withSecret());
    assert.notDeepEqual(await res.json(), { skipped: "throttled" });
  }
  delete process.env.CRON_SECRET;
});
