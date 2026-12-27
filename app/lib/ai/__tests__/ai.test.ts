// npm test: Node's built-in runner, no packages needed.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { classify, route } from "../router.ts";
import { generateWithFallback, AllProvidersFailed, resetResting, isResting } from "../fallback.ts";
import { extractAmounts, validateReply } from "../validator.ts";
import { parseReply } from "../schema.ts";
import { readConfig } from "../config.ts";
import { createGeminiProvider } from "../providers/gemini.ts";
import { createOpenRouterProvider } from "../providers/openrouter.ts";
import { ProviderError, type AssistantReply, type GenerateRequest, type Provider, type ProviderName } from "../types.ts";

const req: GenerateRequest = { system: "s", turns: [{ role: "user", text: "hi" }], maxTokens: 100, timeoutMs: 5000 };
const reply = (text: string, language = "en"): AssistantReply => ({ language, reply: text, intent: "other", needsOperator: false });

function fake(name: ProviderName, models: string[], behave: (model: string) => AssistantReply | ProviderError): Provider & { calls: string[] } {
  const calls: string[] = [];
  return {
    name,
    models,
    configured: true,
    calls,
    async generate(model) {
      calls.push(model);
      const r = behave(model);
      if (r instanceof ProviderError) throw r;
      return { out: r, provider: name, model, usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 };
    },
  };
}

beforeEach(() => resetResting());

// ── Router ───────────────────────────────────────────────────────────

test("router: Gemini first for a short question too, then OpenRouter", () => {
  const d = route([{ role: "user", text: "Do you have a tour to Gonio?" }], { defaultProvider: "auto", fallbackEnabled: true, available: ["gemini", "openrouter"] });
  assert.equal(d.complexity, "simple");
  assert.deepEqual(d.order, ["gemini", "openrouter"]);
});

test("router: trip planning goes to Gemini first, in several languages", () => {
  for (const text of ["Plan a 5 day trip for us", "მინდა 3 დღიანი გეგმა", "Составьте маршрут на 4 дня", "5 gün için öneriniz?", "اقترح برنامج لمدة 3 أيام"]) {
    assert.equal(classify([{ role: "user", text }]).complexity, "complex", text);
  }
});

test("router: a transfer price question naming a route stays simple", () => {
  assert.equal(classify([{ role: "user", text: "Price for route Batumi airport to Kutaisi?" }]).complexity, "simple");
});

test("router: long dialogue is complex", () => {
  const turns = [
    { role: "user" as const, text: "hi" },
    { role: "assistant" as const, text: "hello" },
    { role: "user" as const, text: "tours?" },
    { role: "assistant" as const, text: "yes" },
    { role: "user" as const, text: "ok" },
  ];
  assert.equal(classify(turns).reason, "multi-step dialogue");
});

test("router: missing key means the other provider answers; no fallback keeps one", () => {
  const msg = [{ role: "user" as const, text: "hi" }];
  assert.deepEqual(route(msg, { defaultProvider: "auto", fallbackEnabled: true, available: ["gemini"] }).order, ["gemini"]);
  assert.deepEqual(route(msg, { defaultProvider: "auto", fallbackEnabled: false, available: ["gemini", "openrouter"] }).order, ["gemini"]);
  assert.deepEqual(route(msg, { defaultProvider: "gemini", fallbackEnabled: true, available: ["gemini", "openrouter"] }).order, ["gemini", "openrouter"]);
});

// ── Fallback ─────────────────────────────────────────────────────────

test("fallback: a rate-limited provider rests and Gemini answers", async () => {
  const backup = fake("openrouter", ["g1"], (m) => new ProviderError("openrouter", m, "rate_limit", "429", { status: 429, retryAfterSec: 30 }));
  const gemini = fake("gemini", ["m1"], () => reply("from gemini"));
  const r = await generateWithFallback([gemini, backup], ["openrouter", "gemini"], req, { maxAttempts: 3, budgetMs: 20000 });
  assert.equal(r.result.provider, "gemini");
  assert.equal(r.fellBack, true);
  assert.equal(r.attempts.length, 2);
  assert.ok(isResting("openrouter", "g1"));
  // Next reply skips the resting model without calling it.
  await generateWithFallback([gemini, backup], ["openrouter", "gemini"], req, { maxAttempts: 3, budgetMs: 20000 });
  assert.equal(backup.calls.length, 1);
});

test("fallback: Gemini down → OpenRouter answers", async () => {
  const gemini = fake("gemini", ["m1"], (m) => new ProviderError("gemini", m, "unavailable", "503", { status: 503 }));
  const backup = fake("openrouter", ["g1"], () => reply("from openrouter"));
  const r = await generateWithFallback([gemini, backup], ["gemini", "openrouter"], req, { maxAttempts: 3, budgetMs: 20000 });
  assert.equal(r.result.provider, "openrouter");
});

test("fallback: each model is tried once, attempts are capped", async () => {
  const fail = (p: ProviderName) => (m: string) => new ProviderError(p, m, "timeout", "slow");
  const gemini = fake("gemini", ["m1", "m2"], fail("gemini"));
  const backup = fake("openrouter", ["g1", "g2"], fail("openrouter"));
  await assert.rejects(
    generateWithFallback([gemini, backup], ["gemini", "openrouter"], req, { maxAttempts: 3, budgetMs: 20000 }),
    (err: unknown) => err instanceof AllProvidersFailed && err.attempts.length === 3
  );
  assert.deepEqual([...gemini.calls, ...backup.calls], ["m1", "m2", "g1"]);
});

test("fallback: a refused key skips that provider's other models", async () => {
  const gemini = fake("gemini", ["m1", "m2"], (m) => new ProviderError("gemini", m, "auth", "bad key", { status: 403 }));
  const backup = fake("openrouter", ["g1"], () => reply("ok"));
  const r = await generateWithFallback([gemini, backup], ["gemini", "openrouter"], req, { maxAttempts: 5, budgetMs: 20000 });
  assert.deepEqual(gemini.calls, ["m1"]);
  assert.equal(r.result.provider, "openrouter");
});

test("fallback: unconfigured provider is never called", async () => {
  const backup = { ...fake("openrouter", ["g1"], () => reply("x")), configured: false };
  await assert.rejects(generateWithFallback([backup], ["openrouter"], req, { maxAttempts: 3, budgetMs: 20000 }), AllProvidersFailed);
  assert.equal(backup.calls.length, 0);
});

// ── Validator ────────────────────────────────────────────────────────

test("validator: finds amounts in common formats", () => {
  assert.deepEqual(extractAmounts("Sedan ₾120, minivan 150 GEL, sprinter 1,200 lari").sort((a, b) => a - b), [120, 150, 1200]);
  assert.deepEqual(extractAmounts("от 80 лари"), [80]);
  assert.deepEqual(extractAmounts("₾40–60 per person").sort((a, b) => a - b), [40, 60]);
  assert.deepEqual(extractAmounts("3 days, 4 people, 19 seats"), []);
});

test("validator: a price from the sources passes, an invented one is replaced", () => {
  const sources = ["- Batumi → Kutaisi: 150 km; sedan ₾180, minivan ₾220"];
  assert.equal(validateReply(reply("A sedan costs ₾180."), sources).ok, true);
  const bad = validateReply(reply("Sedan is about 170 GEL.", "ka"), sources);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.issues, ["unverified_price"]);
  assert.deepEqual(bad.unverifiedAmounts, [170]);
  assert.equal(bad.reply.needsOperator, true);
  assert.match(bad.reply.reply, /ოპერატორი/);
});

test("validator: a claimed confirmation is replaced; a promise to confirm is not", () => {
  assert.equal(validateReply(reply("Great, your booking is confirmed for Monday!"), []).ok, false);
  assert.equal(validateReply(reply("Ваша бронь подтверждена.", "ru"), []).ok, false);
  assert.equal(validateReply(reply("Бронь будет подтверждена оператором.", "ru"), []).ok, true);
  assert.equal(validateReply(reply("The team will confirm your booking by WhatsApp."), []).ok, true);
});

// ── Schema, config ───────────────────────────────────────────────────

test("schema: parses fenced JSON and normalizes fields", () => {
  const r = parseReply('```json\n{"language":"KA","reply":" გამარჯობა ","intent":"weird","needsOperator":"yes"}\n```');
  assert.deepEqual(r, { language: "ka", reply: "გამარჯობა", intent: "other", needsOperator: false });
  assert.equal(parseReply('{"reply":""}'), null);
  assert.equal(parseReply("not json"), null);
});

test("config: model lists, bounds and defaults from env", () => {
  const c = readConfig({ GEMINI_MODEL: "a, b", GEMINI_FALLBACK_MODELS: "b,c", AI_TIMEOUT: "999999", AI_FALLBACK_ENABLED: "0", AI_DEFAULT_PROVIDER: "OPENROUTER" });
  assert.deepEqual(c.geminiModels.slice(0, 4), ["a", "b", "c", "gemini-helium"]);
  assert.equal(c.timeoutMs, 30000);
  assert.equal(c.fallbackEnabled, false);
  assert.equal(c.defaultProvider, "openrouter");
  assert.equal(c.enabled, false);
  // Groq is gone for good, also with its old variables still in Vercel.
  assert.equal(readConfig({ AI_DEFAULT_PROVIDER: "groq", GROQ_API_KEY: "gsk_12345678" }).defaultProvider, "auto");
  assert.ok(!JSON.stringify(readConfig({ GROQ_API_KEY: "gsk_12345678", GROQ_MODEL: "x" })).includes("gsk_"));
  // Retired names left in Vercel are replaced.
  assert.deepEqual(readConfig({ GEMINI_FALLBACK_MODELS: "gemini-3.5-flash,gemini-3.6-flash" }).geminiModels.filter((m) => m === "gemini-3.6-flash" || m === "gemini-3.5-flash"), ["gemini-3.6-flash"]);
  assert.deepEqual(readConfig({ OPENROUTER_API_KEY: "sk-or-12345", OPENROUTER_API_KEY_2: "sk-or-67890" }).openrouterKeys, ["sk-or-12345", "sk-or-67890"]);
  const best = ["gemini-helium", "gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  assert.deepEqual(readConfig({ GEMINI_MODEL: "KEY=VALUE" }).geminiModels, best);
  // The best first, whatever the old Vercel variable names; Georgian too.
  assert.deepEqual(readConfig({ GEMINI_MODEL: "gemini-3.5-flash-lite" }).geminiModels, best);
  assert.deepEqual(readConfig({ GEMINI_MODEL: "gemini-5-new" }).geminiModels, ["gemini-5-new", ...best]);
  // An old or weaker model in a variable never goes before the best ones.
  assert.deepEqual(readConfig({ GEMINI_MODEL: "gemini-2.5-flash", GEMINI_FALLBACK_MODELS: "gemini-3.5-flash-lite,gemini-4-lite", GEMINI_GEORGIAN_MODEL: "gemini-3.1-flash-lite" }).geminiModels, [
    ...best.slice(0, 3), "gemini-2.5-flash", "gemini-4-lite", ...best.slice(3),
  ]);
});

// ── Providers (HTTP mocked) ──────────────────────────────────────────

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } }));
const answerJson = JSON.stringify({ language: "en", reply: "Hello", intent: "greeting", needsOperator: false });

test("gemini provider: request shape and usage", async () => {
  let sent: any;
  const p = createGeminiProvider({
    apiKey: "k",
    models: ["gm"],
    fetchImpl: (url, init) => {
      sent = { url, body: JSON.parse(String(init?.body)) };
      return json(200, { candidates: [{ content: { parts: [{ text: answerJson }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
    },
  });
  const r = await p.generate("gm", { ...req, turns: [{ role: "assistant", text: "x" }, { role: "user", text: "hi" }] });
  assert.match(sent.url, /models\/gm:generateContent$/);
  assert.equal(sent.body.contents[0].role, "user");
  // 100 for the answer, the rest for thinking; Flash-Lite hardly thinks.
  assert.equal(sent.body.generationConfig.maxOutputTokens, 1600);
  await p.generate("gm-lite", req);
  assert.equal(sent.body.generationConfig.maxOutputTokens, 100);
  assert.equal(r.out.reply, "Hello");
  assert.deepEqual(r.usage, { inputTokens: 10, outputTokens: 5 });
});

test("openai-style provider: JSON mode with the schema in the prompt, 429 becomes rate_limit with retry-after", async () => {
  let sent: any;
  const ok = createOpenRouterProvider({
    apiKey: "k",
    models: ["openai/gpt-oss-20b"],
    fetchImpl: (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return json(200, { choices: [{ message: { content: answerJson } }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
    },
  });
  const r = await ok.generate("openai/gpt-oss-20b", req);
  assert.equal(sent.response_format.type, "json_object");
  assert.match(sent.messages[0].content, /needsOperator/);
  assert.equal(r.usage.inputTokens, 7);

  const limited = createOpenRouterProvider({ apiKey: "k", models: ["m"], fetchImpl: () => json(429, { error: { message: "slow down" } }, { "retry-after": "12" }) });
  await assert.rejects(limited.generate("m", req), (err: unknown) => err instanceof ProviderError && err.kind === "rate_limit" && err.retryAfterSec === 12);

  const garbage = createOpenRouterProvider({ apiKey: "k", models: ["llama"], fetchImpl: () => json(200, { choices: [{ message: { content: "oops" } }] }) });
  await assert.rejects(garbage.generate("llama", req), (err: unknown) => err instanceof ProviderError && err.kind === "invalid_output");
});
