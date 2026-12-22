import type { GenerateRequest, ProviderName } from "./types.ts";

// Request size limits. Groq's free tier refuses any request larger than the
// model's tokens-per-minute limit with 413 ("Request too large ... Limit 8000,
// Requested 11283"), and counts max_completion_tokens in. The inbox prompt
// (the whole company brief) is about 11 000 tokens, so it can never fit the
// gpt-oss models there: they are skipped for it without a call, and the
// fallback goes on to a model that can take it.

// Free-tier TPM limits (console.groq.com → Settings → Limits, December 2026).
const KNOWN: Record<string, number> = {
  "groq/openai/gpt-oss-20b": 8000,
  "groq/openai/gpt-oss-120b": 8000,
  "groq/llama-3.3-70b-versatile": 12000,
  "groq/meta-llama/llama-4-scout-17b-16e-instruct": 30000,
  "groq/qwen/qwen3-32b": 6000,
  "groq/llama-3.1-8b-instant": 6000,
};

// Limits read from 413 answers, and how far our estimate was off.
const learned = new Map<string, number>();
const factor = new Map<ProviderName, number>();

export function resetLimits() {
  learned.clear();
  factor.clear();
}

// A rough count without a tokenizer: Latin text is about 4 characters a
// token, Georgian, Cyrillic and Arabic far fewer.
export function estimateTokens(text: string): number {
  const s = String(text || "");
  const other = (s.match(/[^\u0000-\u024F]/gu) || []).length;
  return Math.ceil((s.length - other) / 3.6 + other / 1.6);
}

export function requestTokens(req: Pick<GenerateRequest, "system" | "turns" | "maxTokens">, provider?: ProviderName): number {
  const tokens = estimateTokens(req.system + req.turns.map((t) => t.text).join("\n")) + req.turns.length * 8;
  return Math.ceil(tokens * (provider ? factor.get(provider) || 1 : 1)) + (req.maxTokens || 0);
}

export function tokenLimit(provider: ProviderName, model: string): number | null {
  return learned.get(`${provider}/${model}`) || KNOWN[`${provider}/${model}`] || null;
}

// Does this request fit the model? Unknown limits fit.
export function fits(provider: ProviderName, model: string, req: Pick<GenerateRequest, "system" | "turns" | "maxTokens">): boolean {
  const limit = tokenLimit(provider, model);
  return !limit || requestTokens(req, provider) <= limit;
}

// From a 413 message: the model's limit, and the provider's real count of
// this request (which corrects our estimate for the next ones).
export function learnLimit(provider: ProviderName, model: string, message: string, req: Pick<GenerateRequest, "system" | "turns" | "maxTokens">) {
  const m = /Limit\s*(\d+)\D+Requested\s*(\d+)/i.exec(message || "");
  if (!m) return;
  learned.set(`${provider}/${model}`, Number(m[1]));
  const estimate = requestTokens(req) - (req.maxTokens || 0);
  const real = Number(m[2]) - (req.maxTokens || 0);
  if (estimate > 0 && real > estimate) factor.set(provider, Math.min(3, Math.max(factor.get(provider) || 1, real / estimate)));
}
