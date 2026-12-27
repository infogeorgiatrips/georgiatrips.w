import type { GenerateRequest, ProviderName } from "./types.ts";

// Request size limits. A provider may refuse a request larger than the model's
// tokens-per-minute limit with 413 ("Request too large ... Limit 8000,
// Requested 11283"), counting max_completion_tokens in. Such a model gets the
// short prompt from then on (compact.ts), or is skipped without a call when
// there is none. The full prompt fits Gemini's and OpenRouter's models.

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

type Sized = Pick<GenerateRequest, "system" | "turns" | "maxTokens" | "schema">;

export function requestTokens(req: Sized, provider?: ProviderName): number {
  // A schema of the caller's own goes into the prompt (providers/openai.ts).
  const schema = req.schema ? JSON.stringify(req.schema) : "";
  const tokens = estimateTokens(req.system + schema + req.turns.map((t) => t.text).join("\n")) + req.turns.length * 8;
  return Math.ceil(tokens * (provider ? factor.get(provider) || 1 : 1)) + (req.maxTokens || 0);
}

export function tokenLimit(provider: ProviderName, model: string): number | null {
  return learned.get(`${provider}/${model}`) || null;
}

// Does this request fit the model? Unknown limits fit.
export function fits(provider: ProviderName, model: string, req: Sized): boolean {
  const limit = tokenLimit(provider, model);
  return !limit || requestTokens(req, provider) <= limit;
}

// From a 413 message: the model's limit, and the provider's real count of
// this request (which corrects our estimate for the next ones).
export function learnLimit(provider: ProviderName, model: string, message: string, req: Sized) {
  const m = /Limit\s*(\d+)\D+Requested\s*(\d+)/i.exec(message || "");
  if (!m) return;
  learned.set(`${provider}/${model}`, Number(m[1]));
  const estimate = requestTokens(req) - (req.maxTokens || 0);
  const real = Number(m[2]) - (req.maxTokens || 0);
  if (estimate > 0 && real > estimate) factor.set(provider, Math.min(3, Math.max(factor.get(provider) || 1, real / estimate)));
}
