import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { route } from "../router.ts";
import { generateWithFallback, resetResting, isResting } from "../fallback.ts";
import { parseJson, toJsonSchema } from "../schema.ts";
import { createGeminiProvider } from "../providers/gemini.ts";
import { createOpenRouterProvider } from "../providers/openrouter.ts";
import type { FetchLike } from "../types.ts";

beforeEach(() => resetResting());

const both = { defaultProvider: "auto" as const, fallbackEnabled: true, available: ["gemini", "openrouter"] as ("gemini" | "openrouter")[] };

test("router: a short question in Georgian goes to Gemini first", () => {
  const d = route([{ role: "user", text: "ტური გაქვთ გონიოში?" }], both);
  assert.deepEqual(d.order, ["gemini", "openrouter"]);
  // Latin-script Georgian gets a reply in Georgian script too: Gemini.
  assert.deepEqual(route([{ role: "user", text: "gamarjoba, ra girs?" }], both).order, ["gemini", "openrouter"]);
});

test("schema: Gemini's dialect becomes plain JSON Schema", () => {
  const s = toJsonSchema({
    type: "OBJECT",
    properties: { a: { type: "STRING" }, b: { type: "ARRAY", items: { type: "INTEGER" } } },
    required: ["a"],
    propertyOrdering: ["a", "b"],
  });
  assert.deepEqual(s, {
    type: "object",
    properties: { a: { type: "string" }, b: { type: "array", items: { type: "integer" } } },
    required: ["a"],
  });
  assert.deepEqual(parseJson('```json\n{"x":1}\n```'), { x: 1 });
  assert.equal(parseJson("[1]"), null);
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("custom schema: Gemini 429 → OpenRouter answers the inbox's own JSON", async () => {
  const sent: any[] = [];
  const geminiFetch: FetchLike = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return json({ error: { message: "Quota exceeded, limit: 20 per day" } }, 429);
  };
  const routerFetch: FetchLike = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return json({ choices: [{ message: { content: '{"reply":"Hi","requestReady":false}' } }], usage: {} });
  };
  const schema = { type: "object", properties: { reply: { type: "string" }, requestReady: { type: "boolean" } }, required: ["reply"] };
  const { result, attempts } = await generateWithFallback(
    [
      createGeminiProvider({ apiKey: "k", models: ["g1"], fetchImpl: geminiFetch }),
      createOpenRouterProvider({ apiKey: "k", models: ["openai/gpt-oss-20b"], fetchImpl: routerFetch }),
    ],
    ["gemini", "openrouter"],
    { system: "s", turns: [{ role: "user", text: "hi" }], schema, maxTokens: 100, timeoutMs: 5000 },
    { maxAttempts: 4, budgetMs: 10000 }
  );
  assert.deepEqual(result.json, { reply: "Hi", requestReady: false });
  assert.equal(result.provider, "openrouter");
  assert.equal(attempts.length, 2);
  assert.deepEqual(sent[0].generationConfig.responseJsonSchema, schema);
  // Optional properties: JSON object mode with the schema in the prompt, not strict.
  assert.equal(sent[1].response_format.type, "json_object");
  assert.match(sent[1].messages[0].content, /requestReady/);
});

test("fallback: a retired model (404) rests for hours", async () => {
  const fetch404: FetchLike = async () => json({ error: { message: "model not found" } }, 404);
  const providers = [createOpenRouterProvider({ apiKey: "k", models: ["old"], fetchImpl: fetch404 }), createGeminiProvider({ apiKey: "k", models: ["g"], fetchImpl: async () => json({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }) })];
  await generateWithFallback(providers, ["openrouter", "gemini"], { system: "s", turns: [{ role: "user", text: "x" }], schema: { type: "object" }, maxTokens: 50, timeoutMs: 5000 }, { maxAttempts: 3, budgetMs: 10000 });
  assert.equal(isResting("openrouter", "old", Date.now() + 60 * 60 * 1000), true);
});
