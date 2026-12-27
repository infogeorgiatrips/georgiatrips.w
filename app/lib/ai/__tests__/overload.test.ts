import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { generateWithFallback, resetResting, AllProvidersFailed } from "../fallback.ts";
import { learnLimit, requestTokens, resetLimits } from "../limits.ts";
import { compactPrompt } from "../compact.ts";
import { readConfig } from "../config.ts";
import { parseJson } from "../schema.ts";
import { route } from "../router.ts";
import { createOpenRouterProvider } from "../providers/openrouter.ts";
import { NO_REPLY } from "../schema.ts";
import { keysFrom, keySources, resetKeyRest, restSpent, withKeys } from "../keys.ts";
import { createGeminiProvider } from "../providers/gemini.ts";
import { ProviderError, type FailureKind, type FetchLike, type GenerateRequest, type Provider, type ProviderName } from "../types.ts";

// 23 December 2026, 15:40: two Gemini models answered 503, the third timed
// out, Groq's only model for the full prompt had been shut down, and the
// customer got no answer.

beforeEach(() => {
  resetResting();
  resetLimits();
});

const schema = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] };
const FULL = "Company brief. ".repeat(3000); // ~12 500 tokens
const turns = [{ role: "user" as const, text: "How much is Gonio?" }];
const big: GenerateRequest = { system: FULL, turns, schema, maxTokens: 1200, timeoutMs: 15000 };
const withShort: GenerateRequest = { ...big, compact: { system: "SHORT", turns } };

// A provider whose nth call of a model fails with the nth kind; "ok" answers.
function fake(name: ProviderName, script: Record<string, (FailureKind | "ok")[]>, tick: (ms: number) => void = () => {}, ms = 0) {
  const calls: { model: string; system: string; timeoutMs: number }[] = [];
  const provider: Provider = {
    name,
    models: Object.keys(script),
    configured: true,
    async generate(model, req) {
      const n = calls.filter((c) => c.model === model).length;
      calls.push({ model, system: req.system, timeoutMs: req.timeoutMs });
      const step = script[model][n] || script[model].at(-1)!;
      tick(step === "timeout" ? req.timeoutMs : ms);
      if (step !== "ok") throw new ProviderError(name, model, step, "x", { status: step === "unavailable" ? 503 : null });
      return { out: NO_REPLY, json: { reply: "Hi" }, provider: name, model, usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 };
    },
  };
  return { provider, calls };
}

const clocked = () => {
  let t = 1_000_000;
  const waits: number[] = [];
  return { now: () => t, tick: (ms: number) => void (t += ms), waits, wait: async (ms: number) => void (waits.push(ms), (t += ms)) };
};

test("overload: a 503 is asked once more after a pause, and then answers", async () => {
  const c = clocked();
  const g = fake("gemini", { lite: ["unavailable", "ok"], flash: ["unavailable"] }, c.tick);
  const r = await generateWithFallback([g.provider], ["gemini"], big, { maxAttempts: 9, budgetMs: 40000, retryPauseMs: 2500, now: c.now, wait: c.wait });
  assert.deepEqual(g.calls.map((x) => x.model), ["lite", "flash", "lite"]);
  assert.deepEqual(c.waits, [2500]);
  assert.equal(r.attempts.at(-1)?.retry, true);
  assert.equal(r.compact, false);
});

test("overload: only 503 is repeated, two models at most, never endlessly", async () => {
  const c = clocked();
  const g = fake("gemini", { a: ["unavailable"], b: ["unavailable"], c: ["unavailable"], d: ["rate_limit"], e: ["not_found"] }, c.tick);
  await assert.rejects(
    generateWithFallback([g.provider], ["gemini"], big, { maxAttempts: 9, budgetMs: 40000, retryPauseMs: 2500, now: c.now, wait: c.wait }),
    AllProvidersFailed
  );
  assert.deepEqual(g.calls.map((x) => x.model), ["a", "b", "c", "d", "e", "a", "b"]);
});

test("overload: without a pause set (website chat) nothing is repeated", async () => {
  const g = fake("gemini", { a: ["unavailable", "ok"] });
  await assert.rejects(generateWithFallback([g.provider], ["gemini"], big, { maxAttempts: 3, budgetMs: 25000 }), AllProvidersFailed);
  assert.equal(g.calls.length, 1);
});

test("overload: the next customer, seconds later, still gets Gemini tried", async () => {
  const c = clocked();
  const g = fake("gemini", { a: ["unavailable", "unavailable", "ok"] }, c.tick);
  const opts = { maxAttempts: 9, budgetMs: 40000, retryPauseMs: 2500, now: c.now, wait: c.wait };
  await assert.rejects(generateWithFallback([g.provider], ["gemini"], big, opts), AllProvidersFailed);
  const r = await generateWithFallback([g.provider], ["gemini"], big, opts);
  assert.equal(r.result.model, "a");
  assert.deepEqual(c.waits, [2500]); // the second customer does not wait
});

test("the real failure: Gemini down and slow, the backup answers from the short prompt in time", async () => {
  const c = clocked();
  const gemini = fake("gemini", { lite: ["unavailable"], flash: ["timeout"], old: ["timeout"] }, c.tick);
  learnLimit("openrouter", "small", "Limit 8000, Requested 12000", big);
  const backup = fake("openrouter", { small: ["ok"] }, c.tick);
  const r = await generateWithFallback([gemini.provider, backup.provider], ["gemini", "openrouter"], withShort, {
    maxAttempts: 9,
    budgetMs: 40000,
    retryPauseMs: 2500,
    keepForNextMs: 10000,
    now: c.now,
    wait: c.wait,
  });
  assert.equal(r.result.provider, "openrouter");
  assert.equal(r.compact, true);
  assert.equal(backup.calls[0].system, "SHORT");
  assert.ok(gemini.calls.every((x) => x.system === FULL));
  assert.ok(backup.calls[0].timeoutMs >= 9000, `only ${backup.calls[0].timeoutMs} ms left for the backup`);
});

test("short prompt: not used where the full one fits; a small model is skipped without one", async () => {
  const router = fake("openrouter", { "google/gemma-4-31b-it:free": ["ok"] });
  const r = await generateWithFallback([router.provider], ["openrouter"], withShort, { maxAttempts: 9, budgetMs: 40000 });
  assert.equal(r.compact, false);
  assert.equal(router.calls[0].system, FULL);
  learnLimit("openrouter", "small", "Limit 8000, Requested 12000", big);
  const backup = fake("openrouter", { small: ["ok"] });
  await assert.rejects(generateWithFallback([backup.provider], ["openrouter"], big, { maxAttempts: 9, budgetMs: 40000 }), AllProvidersFailed);
  assert.equal(backup.calls.length, 0);
});

test("short prompt: stays under 8 000 tokens even with long rules, notes and Georgian text", () => {
  const georgian = "ბათუმიდან გონიოს ტური, ფასი მანქანაზე. ".repeat(200);
  const short = compactPrompt(
    {
      channel: "WhatsApp",
      today: "Wednesday, 23 December 2026",
      language: "Georgian",
      // ~6 000 characters are always there: company facts, tour names, transfer rules.
      knowledge: (chars) => "Fixed price per vehicle. ".repeat(240) + "- Tour Gonio: ₾250 per vehicle. ".repeat(200).slice(0, chars),
      instructions: Array.from({ length: 60 }, (_, i) => `წესი ${i}: ${georgian.slice(0, 100)}`).join("\n"),
      chat: georgian.slice(0, 1200),
    },
    Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), text: `${i} ${georgian.slice(0, 300)}` }))
  );
  assert.ok(short.turns.length <= 8);
  assert.equal(short.turns[0].role, "user");
  assert.match(short.turns.at(-2)!.text, /^28 /);
  const req = { ...short, schema, maxTokens: 1200 };
  assert.ok(requestTokens(req) <= 8000, String(requestTokens(req)));
});

test("router: OpenRouter comes after Gemini, before paid Claude", () => {
  const d = route([{ role: "user", text: "Tour to Gonio?" }], { defaultProvider: "auto", fallbackEnabled: true, available: ["gemini", "openrouter", "claude"] });
  assert.deepEqual(d.order, ["gemini", "openrouter", "claude"]);
  assert.deepEqual(d.reserve, ["claude"]);
});

test("providers: OpenRouter's request, its errors inside a 200", async () => {
  let sent: any;
  const reply = (body: unknown): FetchLike => async (url, init) => {
    sent = { url, auth: (init?.headers as Record<string, string>).Authorization, ...JSON.parse(String(init?.body)) };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const ok = { choices: [{ message: { content: 'Here it is: {"reply":"Hi"}' } }] };
  const small = { system: "s", turns, schema, maxTokens: 100, timeoutMs: 5000 };
  const r = await createOpenRouterProvider({ apiKey: "sk-or", models: ["m:free"], fetchImpl: reply(ok) }).generate("m:free", small);
  assert.deepEqual(r.json, { reply: "Hi" });
  assert.equal(r.provider, "openrouter");
  assert.match(sent.url, /openrouter\.ai/);
  assert.equal(sent.auth, "Bearer sk-or");
  assert.deepEqual(sent.reasoning, { effort: "low" });

  const down = createOpenRouterProvider({ apiKey: "k", models: ["m:free"], fetchImpl: reply({ error: { code: 503, message: "overloaded" } }) });
  await assert.rejects(down.generate("m:free", small), (e: ProviderError) => e.kind === "unavailable" && e.status === 503);

  assert.equal(sent.response_format.type, "json_object");
  assert.equal(parseJson("[1]"), null);
});

test("keys: accounts known to be spent are passed over from the first request", async () => {
  resetKeyRest();
  restSpent([{ provider: "gemini", index: 0, model: "a" }, { provider: "gemini", index: 1, model: "a" }]);
  const used: string[] = [];
  const ask = async (key: string) => void used.push(key);
  await withKeys("gemini", ["k0", "k1", "k2"], "a", ask);
  await withKeys("gemini", ["k0", "k1", "k2"], "b", ask);
  assert.deepEqual(used, ["k2", "k0"]);
  resetKeyRest();
});

test("keys: the best model on every account first, then the next model from account 1", async () => {
  resetKeyRest();
  const asked: string[] = [];
  // Every daily quota is spent except the second model on account 2.
  const fetchImpl: FetchLike = async (url, init) => {
    const model = /models\/([^:]+):/.exec(url)![1];
    const key = (init?.headers as Record<string, string>)["x-goog-api-key"];
    asked.push(`${key}/${model}`);
    if (key === "acc2" && model === "second") return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"Hi"}' }] } }] }), { status: 200 });
    return new Response(JSON.stringify({ error: { message: "Quota exceeded: requests per day, limit: 20" } }), { status: 429 });
  };
  const gemini = createGeminiProvider({ apiKey: ["acc1", "acc2", "acc3"], models: ["best", "second", "third"], fetchImpl });
  const ask = () => generateWithFallback([gemini], ["gemini"], { ...big, system: "s" }, { maxAttempts: 9, budgetMs: 40000 });
  const r = await ask();
  assert.deepEqual(asked, ["acc1/best", "acc2/best", "acc3/best", "acc1/second", "acc2/second"]);
  assert.equal(r.result.model, "second");
  // The next customer goes straight to the account that answered.
  asked.length = 0;
  await ask();
  assert.deepEqual(asked, ["acc2/second"]);
  resetKeyRest();
});

test("keys: found under any sensible name, and every unused one is explained", () => {
  const env = {
    GEMINI_API_KEY: "AQ.first-key-1111",
    GEMINI_API_KEY2: "AIzaSecond2222",
    GEMINI_KEY_3: ' "AIzaThird3333" ',
    gemini_api_key_10: "AIzaTenth0000",
    GEMINI_API_KEY_4: "AIzaSecond2222",
    GEMINI_API_KEY_5: "",
    GEMINI_API_KEY_6: "GEMINI_API_KEY_6=AIzaSixth6666",
    GEMINI_API_KEYS: "AIzaList7777, AIzaList8888\nAIzaList9999",
    GEMINI_MODEL: "gemini-3.5-flash-lite",
    GEMINI_API_KEY_7: "https://aistudio.google.com/api-keys",
    OPENROUTER_API_KEY: "sk-or-5555",
  };
  assert.deepEqual(keysFrom(env, "GEMINI").map((k) => k.slice(-4)), ["1111", "2222", "3333", "6666", "0000", "7777", "8888", "9999"]);
  const bad = keySources(env, "GEMINI").filter((s) => s.status !== "ok");
  assert.deepEqual(bad, [
    { name: "GEMINI_API_KEY_4", status: "duplicate", sameAs: "GEMINI_API_KEY2" },
    { name: "GEMINI_API_KEY_5", status: "empty" },
    { name: "GEMINI_API_KEY_7", status: "invalid" },
  ]);
  assert.ok(!JSON.stringify(keySources(env, "GEMINI")).includes("AIzaSecond2222"));
  assert.deepEqual(keysFrom(env, "OPENROUTER"), ["sk-or-5555"]);
});

test("short prompt: the owner's rules stay whole; company data gives way first", () => {
  // As long as the owner's 19 rules of December 2026.
  const instructions = Array.from({ length: 19 }, (_, i) => `- Rule ${i}: ${"always keep to this rule, in every language. ".repeat(4)}END`).join("\n");
  const { system } = compactPrompt(
    { channel: "WhatsApp", today: "x", knowledge: (n) => "Fixed price per vehicle. ".repeat(250) + "d".repeat(n), instructions, chat: "c".repeat(700) },
    [{ role: "user", text: "How much is a taxi from Batumi airport?" }]
  );
  assert.equal(system.match(/END/g)?.length, 19);
  assert.match(system, /customerWants[\s\S]*owner's rules one by one[^]*$/);
});

// Models that take a while: { model: [ms, "ok" | failure] }.
function timed(script: Record<string, [number, FailureKind | "ok"]>) {
  const calls: string[] = [];
  const provider: Provider = {
    name: "gemini",
    models: Object.keys(script),
    configured: true,
    async generate(model) {
      calls.push(model);
      const [ms, step] = script[model];
      await new Promise((resolve) => setTimeout(resolve, ms));
      if (step !== "ok") throw new ProviderError("gemini", model, step, "x", { status: null });
      return { out: NO_REPLY, json: { reply: model }, provider: "gemini", model, usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: ms };
    },
  };
  return { provider, calls };
}
const fast = { maxAttempts: 9, budgetMs: 40000, retryPauseMs: 5, hold: { provider: "gemini" as const, models: 2, timeoutMs: 20000, hedgeMs: 40, nextMs: 25 } };

test("speed: a slow best model gets the second best beside it, never a weaker one; the first answer wins", async () => {
  const g = timed({ best: [400, "ok"], second: [10, "ok"], weak: [0, "ok"] });
  const t0 = Date.now();
  const r = await generateWithFallback([g.provider], ["gemini"], big, fast);
  assert.equal(r.result.model, "second");
  assert.ok(Date.now() - t0 < 300);
  assert.deepEqual(g.calls, ["best", "second"]);
  // Both requests count; the slow one is no failure, and the answer is last.
  assert.deepEqual(r.attempts.map((a) => [a.model, a.ok, Boolean(a.superseded)]), [["best", false, true], ["second", true, false]]);
  await new Promise((resolve) => setTimeout(resolve, 450));
  assert.equal(r.attempts.length, 2);
});

test("speed: a best model that answers in time costs one request", async () => {
  const g = timed({ best: [5, "ok"], second: [5, "ok"] });
  await generateWithFallback([g.provider], ["gemini"], big, fast);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.deepEqual(g.calls, ["best"]);
});

test("speed: when the helper fails, the slow best model is still waited for", async () => {
  const g = timed({ best: [150, "ok"], second: [5, "unavailable"], weak: [0, "ok"] });
  const r = await generateWithFallback([g.provider], ["gemini"], big, { ...fast, hold: { ...fast.hold, nextMs: 400 } });
  assert.equal(r.result.model, "best");
  assert.deepEqual(g.calls, ["best", "second"]);
});

test("speed: when the best models all hang, the lite one answers; nobody waits for the timeouts", async () => {
  const g = timed({ best: [2000, "ok"], second: [2000, "ok"], full: [2000, "ok"], lite: [5, "ok"] });
  const ask = async () => {
    const t0 = Date.now();
    g.calls.length = 0;
    const r = await generateWithFallback([g.provider], ["gemini"], big, fast);
    return { r, ms: Date.now() - t0 };
  };
  const one = await ask();
  assert.equal(one.r.result.model, "lite");
  assert.deepEqual(g.calls, ["best", "second", "full", "lite"]);
  assert.ok(one.ms < 400, `${one.ms} ms`);
  // The next customer still gets the best asked first, but waits for them less.
  const two = await ask();
  assert.deepEqual(g.calls, ["best", "second", "full", "lite"]);
  assert.ok(two.ms < one.ms, `${two.ms} ms after ${one.ms} ms`);
});

test("speed: a weaker model is not asked while one of the best still has its time", async () => {
  const g = timed({ best: [60, "ok"], second: [1, "unavailable"], weak: [0, "ok"] });
  const r = await generateWithFallback([g.provider], ["gemini"], big, { ...fast, hold: { ...fast.hold, hedgeMs: 30, nextMs: 200 } });
  assert.equal(r.result.model, "best");
  assert.deepEqual(g.calls, ["best", "second"]);
});

test("the real failure of 27 December: helium, hydrogen and 3.6 Flash hang, the budget is not used up", async () => {
  const { generateJson } = await import("../json.ts");
  const config = readConfig({ GEMINI_API_KEY: "AIzaKeyNumber1" });
  const asked: string[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const model = /models\/([^:]+):/.exec(url)![1];
    asked.push(model);
    if (!model.includes("lite")) await new Promise((_, reject) => (init?.signal as AbortSignal).addEventListener("abort", () => reject(Object.assign(new Error("aborted due to timeout"), { name: "TimeoutError" }))));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"Hi"}' }] } }] }), { status: 200 });
  };
  const gemini = createGeminiProvider({ apiKey: config.geminiKeys, models: config.geminiModels, fetchImpl });
  const r = await generateJson({ system: "s", turns, schema }, config, [gemini], { hedgeMs: 40, nextMs: 20 });
  assert.equal(r.model, "gemini-3.5-flash-lite");
  assert.deepEqual(asked, ["gemini-helium", "gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.5-flash-lite"]);
});
