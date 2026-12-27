import { readConfig, type AiConfig } from "./config.ts";
import { generateWithFallback, AllProvidersFailed, type Attempt } from "./fallback.ts";
import { createGeminiProvider } from "./providers/gemini.ts";
import { createGroqProvider } from "./providers/groq.ts";
import { createOpenRouterProvider } from "./providers/openrouter.ts";
import { createClaudeProvider } from "./providers/claude.ts";
import { route } from "./router.ts";
import type { ChatTurn, Provider, ProviderName } from "./types.ts";

// One JSON answer in a shape of the caller's own, from whichever free model
// answers: the inbox (WhatsApp, Messenger, Instagram), the manager relay and
// the mail summaries use the same providers, router and fallback as the
// website assistant, so every Gemini and Groq model's free quota counts.

export interface JsonRequest {
  system: string;
  turns: ChatTurn[];
  // Plain JSON Schema (schema.ts toJsonSchema converts Gemini's dialect).
  schema: Record<string, unknown>;
  // "auto": the best models first (BEST_ORDER).
  prefer?: "auto" | ProviderName;
  // A short version for models the full prompt is too large for (compact.ts).
  compact?: { system: string; turns: ChatTurn[] };
  maxTokens?: number;
  budgetMs?: number;
}

export interface JsonResult {
  json: Record<string, unknown>;
  provider: ProviderName;
  model: string;
  // Answered from the short version.
  compact: boolean;
  attempts: Attempt[];
}

export function providersFor(config: AiConfig): Provider[] {
  return [
    createGeminiProvider({ apiKey: config.geminiKeys?.length ? config.geminiKeys : config.geminiKey, models: config.geminiModels, thinkingLevel: config.geminiThinkingLevel }),
    createGroqProvider({ apiKey: config.groqKeys?.length ? config.groqKeys : config.groqKey, models: config.groqModels }),
    createOpenRouterProvider({ apiKey: config.openrouterKeys || [], models: config.openrouterModels || [] }),
    createClaudeProvider({ apiKey: config.claudeRole === "off" ? "" : config.claudeKey, models: config.claudeModels, effort: config.claudeEffort }),
  ];
}

// Gemini's models write best and read the whole company brief; then OpenRouter,
// which reads it too; Groq's free models take 8 000 tokens a minute, so they
// come last, with the short version if there is one. Every request keeps to
// this order, short ones too: no provider gets a turn while a better one still
// has quota.
const BEST_ORDER: ProviderName[] = ["gemini", "openrouter", "groq"];
// The best Gemini models are not given up at the first "overloaded" (503):
// they are asked again after a pause before a weaker one gets a turn, and the
// next customer's request starts with them again.
const HOLD_BEST = 2;
// They think a little before they write: a slow answer of theirs is better
// than a quick one of a weaker model.
const BEST_TIMEOUT_MS = 22000;
// An overloaded Gemini model is asked again after this pause (fallback.ts).
const RETRY_PAUSE_MS = 2500;
// Gemini's timeouts leave this much for the providers after it.
const KEEP_FOR_NEXT_MS = 10000;

export function aiReady(config: AiConfig = readConfig()): boolean {
  return providersFor(config).some((p) => p.configured);
}

// The API keys of each provider, as their last 4 characters (the usage
// panel shows how many accounts there are, never a whole key).
export function keyEndings(config: AiConfig = readConfig()): { gemini: string[]; groq: string[]; openrouter: string[] } {
  const ends = (keys: string[]) => keys.map((k) => k.slice(-4));
  return { gemini: ends(config.geminiKeys || []), groq: ends(config.groqKeys || []), openrouter: ends(config.openrouterKeys || []) };
}

// Every model that may answer, in no particular order (the usage panel).
export function allModels(config: AiConfig = readConfig()): { provider: ProviderName; model: string }[] {
  return providersFor(config)
    .filter((p) => p.configured)
    .flatMap((p) => p.models.map((model) => ({ provider: p.name, model })));
}

export async function generateJson(req: JsonRequest, config: AiConfig = readConfig(), providers: Provider[] = providersFor(config)): Promise<JsonResult> {
  const available = providers.filter((p) => p.configured).map((p) => p.name);
  const decision = route(req.turns, {
    defaultProvider: req.prefer || "auto",
    fallbackEnabled: config.fallbackEnabled,
    available,
    claudeRole: config.claudeRole,
  });
  const maxTokens = req.maxTokens || 1200;
  if (config.fallbackEnabled) {
    // The free ones in this order, in the places they already had; Claude and
    // a provider asked for by name stay where they are.
    const fixed = (p: ProviderName) => p === "claude" || p === req.prefer;
    const free = BEST_ORDER.filter((p) => decision.order.includes(p) && !fixed(p));
    decision.order = decision.order.map((p) => (fixed(p) ? p : (free.shift() as ProviderName)));
  }
  const models = providers.filter((p) => p.configured).reduce((n, p) => n + p.models.length, 0);
  const { result, attempts, compact } = await generateWithFallback(
    providers,
    decision.order,
    { system: req.system, turns: req.turns, schema: req.schema, maxTokens, timeoutMs: config.timeoutMs, compact: req.compact },
    // Every free model once if need be: each has a free quota of its own.
    // Claude (paid) is held back as the reserve unless routed first.
    { maxAttempts: Math.max(config.maxAttempts, models), budgetMs: req.budgetMs || 45000, reserve: decision.reserve, retryPauseMs: RETRY_PAUSE_MS, keepForNextMs: KEEP_FOR_NEXT_MS, hold: { provider: "gemini", models: HOLD_BEST, timeoutMs: Math.max(config.timeoutMs, BEST_TIMEOUT_MS) } }
  );
  if (!result.json) throw new AllProvidersFailed(attempts);
  return { json: result.json, provider: result.provider, model: result.model, compact, attempts };
}

export { AllProvidersFailed };

const KEY_CHECK: Partial<Record<ProviderName, string>> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
  groq: "https://api.groq.com/openai/v1/models",
  // The key's own record: OpenRouter's model list is public, any key gets it.
  openrouter: "https://openrouter.ai/api/v1/key",
};

// Asks each provider whether it accepts each key, with its model list (free:
// no quota is spent). For the admin's "check keys" button.
export async function checkKeys(
  config: AiConfig = readConfig(),
  fetchImpl: typeof fetch = fetch
): Promise<{ provider: ProviderName; index: number; end: string; ok: boolean; status: number | null; message: string }[]> {
  const ask = async (provider: ProviderName, key: string, index: number) => {
    const url = KEY_CHECK[provider];
    if (!url) return { provider, index, end: key.slice(-4), ok: false, status: null, message: "no check" };
    const headers: Record<string, string> = provider === "gemini" ? { "x-goog-api-key": key } : { Authorization: `Bearer ${key}` };
    try {
      const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(8000) });
      const data = (await res.json().catch(() => ({}))) as any;
      return { provider, index, end: key.slice(-4), ok: res.ok, status: res.status, message: res.ok ? "" : String(data?.error?.message || res.statusText).slice(0, 200) };
    } catch (err) {
      return { provider, index, end: key.slice(-4), ok: false, status: null, message: String((err as Error)?.message || err).slice(0, 200) };
    }
  };
  return Promise.all([
    ...(config.geminiKeys || []).map((k, i) => ask("gemini", k, i)),
    ...(config.groqKeys || []).map((k, i) => ask("groq", k, i)),
    ...(config.openrouterKeys || []).map((k, i) => ask("openrouter", k, i)),
  ]);
}
