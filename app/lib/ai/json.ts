import { readConfig, type AiConfig } from "./config.ts";
import { generateWithFallback, AllProvidersFailed, type Attempt } from "./fallback.ts";
import { createGeminiProvider } from "./providers/gemini.ts";
import { createGroqProvider } from "./providers/groq.ts";
import { createOpenRouterProvider } from "./providers/openrouter.ts";
import { createClaudeProvider } from "./providers/claude.ts";
import { route } from "./router.ts";
import { requestTokens } from "./limits.ts";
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
  // "auto": the router decides by the conversation.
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

const LARGE_REQUEST = 8000;
// An overloaded Gemini model is asked again after this pause (fallback.ts).
const RETRY_PAUSE_MS = 2500;
// Gemini's timeouts leave this much for the providers after it.
const KEEP_FOR_NEXT_MS = 10000;

const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/u;

// For a customer writing in Georgian, the Gemini model that writes Georgian
// best goes first; the others stay as fallbacks.
export function configFor(turns: ChatTurn[], config: AiConfig): AiConfig {
  const latest = turns.filter((t) => t.role === "user").at(-1)?.text || "";
  const first = config.geminiGeorgianModel;
  if (!GEORGIAN.test(latest) || !first) return config;
  return { ...config, geminiModels: [first, ...config.geminiModels.filter((m) => m !== first)] };
}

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

export async function generateJson(req: JsonRequest, baseConfig: AiConfig = readConfig()): Promise<JsonResult> {
  const config = configFor(req.turns, baseConfig);
  const providers = providersFor(config);
  const available = providers.filter((p) => p.configured).map((p) => p.name);
  const decision = route(req.turns, {
    defaultProvider: req.prefer && req.prefer !== "auto" ? req.prefer : config.defaultProvider,
    fallbackEnabled: config.fallbackEnabled,
    available,
    claudeRole: config.claudeRole,
  });
  // A large prompt (the inbox sends the whole company brief, ~11 000
  // tokens) goes first to the providers that can read all of it: Gemini, then
  // OpenRouter. Groq's free models take 8 000 tokens a minute, so they come
  // after them, with the short version if there is one.
  const maxTokens = req.maxTokens || 1200;
  if (requestTokens({ system: req.system, turns: req.turns, maxTokens }) > LARGE_REQUEST && decision.order.includes("gemini") && !(req.prefer && req.prefer !== "auto")) {
    const free: ProviderName[] = (["gemini", "openrouter", "groq"] as ProviderName[]).filter((p) => decision.order.includes(p));
    // The free ones in this order, in the places they already had; Claude stays where it is.
    decision.order = decision.order.map((p) => (p === "claude" ? p : (free.shift() as ProviderName)));
  }
  const models = providers.filter((p) => p.configured).reduce((n, p) => n + p.models.length, 0);
  const { result, attempts, compact } = await generateWithFallback(
    providers,
    decision.order,
    { system: req.system, turns: req.turns, schema: req.schema, maxTokens, timeoutMs: config.timeoutMs, compact: req.compact },
    // Every free model once if need be: each has a free quota of its own.
    // Claude (paid) is held back as the reserve unless routed first.
    { maxAttempts: Math.max(config.maxAttempts, models), budgetMs: req.budgetMs || 40000, reserve: decision.reserve, retryPauseMs: RETRY_PAUSE_MS, keepForNextMs: KEEP_FOR_NEXT_MS }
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
