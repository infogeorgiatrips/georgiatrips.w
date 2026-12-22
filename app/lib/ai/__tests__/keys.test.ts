import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { generateWithFallback, resetResting } from "../fallback.ts";
import { keysFrom, resetKeyRest, untilDailyReset, withKeys } from "../keys.ts";
import { ProviderError } from "../types.ts";
import { fits, resetLimits, requestTokens } from "../limits.ts";
import { chatLanguage, replyMatchesLanguage } from "../language.ts";
import { holdingText, isHoldingText } from "../quick.ts";
import { readConfig } from "../config.ts";
import { createGeminiProvider } from "../providers/gemini.ts";
import { createGroqProvider } from "../providers/groq.ts";
import type { FetchLike } from "../types.ts";

beforeEach(() => {
  resetResting();
  resetKeyRest();
  resetLimits();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const schema = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] };
const ok = json.bind(null, { candidates: [{ content: { parts: [{ text: '{"reply":"Hi"}' }] } }] });

test("keys: every GEMINI_API_KEY* is read, broken placeholders are not", () => {
  const env = { GEMINI_API_KEY: "AIzaFirstKey12345", GEMINI_API_KEY_2: "AIzaSecondKey1234", GEMINI_API_KEYS: "AIzaThirdKey12345, KEY=VALUE", GROQ_API_KEY: "" };
  assert.deepEqual(keysFrom(env, "GEMINI"), ["AIzaFirstKey12345", "AIzaThirdKey12345", "AIzaSecondKey1234"]);
  const c = readConfig(env);
  assert.equal(c.geminiKeys.length, 3);
  assert.equal(c.geminiKey, "AIzaFirstKey12345");
  assert.deepEqual(c.groqKeys, []);
});

test("keys: Gemini's first key out of quota (429) → the second account answers the same model", async () => {
  const used: string[] = [];
  const fetchImpl: FetchLike = async (_url, init) => {
    const key = String((init?.headers as Record<string, string>)["x-goog-api-key"]);
    used.push(key);
    return key === "k1" ? json({ error: { message: "Quota exceeded, limit: 20" } }, 429) : ok();
  };
  const { result, attempts } = await generateWithFallback(
    [createGeminiProvider({ apiKey: ["k1", "k2"], models: ["g1"], fetchImpl })],
    ["gemini"],
    { system: "s", turns: [{ role: "user", text: "hi" }], schema, maxTokens: 100, timeoutMs: 5000 },
    { maxAttempts: 3, budgetMs: 10000 }
  );
  assert.deepEqual(used, ["k1", "k2"]);
  assert.equal(result.model, "g1");
  assert.equal(attempts.length, 1);
  // The panel sees both accounts: the first refused (429), the second answered.
  assert.deepEqual(attempts[0].keys?.map((k) => [k.index, k.ok, k.status ?? null]), [[0, false, 429], [1, true, null]]);
  // The spent key rests: the next request goes straight to the second one.
  used.length = 0;
  await generateWithFallback(
    [createGeminiProvider({ apiKey: ["k1", "k2"], models: ["g1"], fetchImpl })],
    ["gemini"],
    { system: "s", turns: [{ role: "user", text: "hi" }], schema, maxTokens: 100, timeoutMs: 5000 },
    { maxAttempts: 3, budgetMs: 10000 }
  );
  assert.deepEqual(used, ["k2"]);
});

test("limits: the 11 000-token inbox prompt skips Groq's 8 000-TPM models without a call", async () => {
  const big = "Company brief. ".repeat(3000); // ~12 500 tokens
  const req = { system: big, turns: [{ role: "user" as const, text: "We are 3 persons" }], schema, maxTokens: 1200, timeoutMs: 5000 };
  assert.ok(requestTokens(req) > 8000);
  assert.equal(fits("groq", "openai/gpt-oss-20b", req), false);
  assert.equal(fits("groq", "meta-llama/llama-4-scout-17b-16e-instruct", req), true);
  const called: string[] = [];
  const groqFetch: FetchLike = async (_url, init) => {
    called.push(JSON.parse(String(init?.body)).model);
    return json({ choices: [{ message: { content: '{"reply":"Hi"}' } }], usage: {} });
  };
  const { result } = await generateWithFallback(
    [createGroqProvider({ apiKey: "k", models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "meta-llama/llama-4-scout-17b-16e-instruct"], fetchImpl: groqFetch })],
    ["groq"],
    req,
    { maxAttempts: 3, budgetMs: 10000 }
  );
  assert.deepEqual(called, ["meta-llama/llama-4-scout-17b-16e-instruct"]);
  assert.equal(result.model, "meta-llama/llama-4-scout-17b-16e-instruct");
});

test("limits: a 413 from an unknown model teaches its limit; the next request skips it", async () => {
  let calls = 0;
  const groqFetch: FetchLike = async () => {
    calls++;
    return json({ error: { message: "Request too large for model `x` on tokens per minute (TPM): Limit 5000, Requested 9000" } }, 413);
  };
  const gemini = createGeminiProvider({ apiKey: "k", models: ["g"], fetchImpl: async () => ok() });
  const req = { system: "x ".repeat(12000), turns: [{ role: "user" as const, text: "hi" }], schema, maxTokens: 500, timeoutMs: 5000 };
  const run = () => generateWithFallback([createGroqProvider({ apiKey: "k", models: ["new-model"], fetchImpl: groqFetch }), gemini], ["groq", "gemini"], req, { maxAttempts: 3, budgetMs: 10000 });
  const first = await run();
  assert.equal(first.result.provider, "gemini");
  assert.equal(first.attempts[0].kind, "too_large");
  await run();
  assert.equal(calls, 1);
});

test("language: an English chat stays English, even for 'We are 3 persons'", () => {
  assert.equal(chatLanguage(["Hello GeorgiaTrips! I'd like help planning a trip in Georgia."]), "en");
  assert.equal(chatLanguage(["Hello! I'd like to ask about tours from Batumi.", "We are 3 persons"]), "en");
  assert.equal(chatLanguage(["Здравствуйте", "3 человека"]), "ru");
  assert.equal(chatLanguage(["gamarjoba, ra girs kazbegi?"]), "ka");
  // The reply the customer got on 21 December would now be caught.
  assert.equal(replyMatchesLanguage("გამარჯობა! მე ვარ Georgia Trips-ის ვირტუალური ასისტენტი.", "en"), false);
  assert.equal(replyMatchesLanguage("Great, 3 people! Which places and what date? 🚗", "en"), true);
});

test("holding text: in the customer's language, recognised so it is not sent twice", () => {
  assert.match(holdingText("en"), /team will reply/);
  assert.match(holdingText("Russian"), /команда/);
  assert.equal(holdingText("xx"), holdingText("en"));
  assert.ok(isHoldingText(holdingText("ka")));
  assert.ok(!isHoldingText("Hello"));
});

test("keys: a spent daily quota rests the key until the reset, then it is used again", async () => {
  let clock = Date.UTC(2026, 11, 22, 12, 0, 0); // 04:00 in California
  const now = () => clock;
  const used: string[] = [];
  const call = async (key: string) => {
    used.push(key);
    if (key === "k1") throw new ProviderError("gemini", "g", "rate_limit", "Quota exceeded for metric: generate_content_free_tier_requests, limit: 20 per day", { status: 429 });
    return key;
  };
  assert.equal(await withKeys("gemini", ["k1", "k2"], "g", call, now), "k2");
  clock += 2 * 60 * 60_000; // two hours later: k1 still rests
  used.length = 0;
  assert.equal(await withKeys("gemini", ["k1", "k2"], "g", call, now), "k2");
  assert.deepEqual(used, ["k2"]);
  clock += untilDailyReset(clock) + 1000; // after midnight in California
  used.length = 0;
  await withKeys("gemini", ["k1", "k2"], "g", call, now);
  assert.equal(used[0], "k1");
});

test("typing: unfinished messages make the assistant wait longer", async () => {
  const { looksUnfinished } = await import("../quick.ts");
  for (const t of ["We want", "and", "We are interesting about snow places,", "ხვალ გვინდა", "Мы хотим", "wait..."]) assert.equal(looksUnfinished(t), true, t);
  for (const t of ["Which tours have?", "We are 3 persons", "Thank you!", "Ok 👍", "24-25-26"]) assert.equal(looksUnfinished(t), false, t);
});

test("follow-up: gentle, in the customer's language, recognised so it is never sent twice", async () => {
  const { followUpText, isFollowUpText, isReceivedText, requestReceivedText } = await import("../quick.ts");
  assert.match(followUpText("en", true), /option work for you/);
  assert.match(followUpText("ka", false), /მომწერეთ/);
  assert.equal(followUpText("xx", true), followUpText("en", true));
  assert.ok(isFollowUpText(followUpText("ru", false)));
  assert.ok(!isFollowUpText("Hello"));
  assert.ok(isReceivedText(requestReceivedText("en", true)!));
});
