import { fits, learnLimit } from "./limits.ts";
import type { KeyEvent } from "./keys.ts";
import { ProviderError, type FailureKind, type GenerateRequest, type Provider, type ProviderName, type ProviderResult } from "./types.ts";

// Automatic fallback between providers, with a bounded number of attempts.
//
// Each model is tried at most once per reply: no retry loop on the same
// model, so a failing provider never multiplies requests. A model that
// failed for a technical reason rests for a while (per server instance), so
// the next visitors go straight to the one that works.

export interface Attempt {
  provider: ProviderName;
  model: string;
  ok: boolean;
  kind?: FailureKind;
  status?: number | null;
  latencyMs: number;
  message?: string;
  // Which API keys were tried (keys.ts), for the per-account usage panel.
  keys?: KeyEvent[];
}

export interface FallbackResult {
  result: ProviderResult;
  attempts: Attempt[];
  // Answered by a provider other than the router's first choice.
  fellBack: boolean;
}

export class AllProvidersFailed extends Error {
  attempts: Attempt[];
  constructor(attempts: Attempt[]) {
    super(
      attempts.length
        ? `all providers failed: ${attempts.map((a) => `${a.provider}/${a.model} ${a.kind}`).join(", ")}`
        : "no provider available"
    );
    this.attempts = attempts;
  }
}

// How long a model rests after each kind of failure.
const REST_MS: Partial<Record<FailureKind, number>> = {
  rate_limit: 60_000,
  unavailable: 30_000,
  timeout: 30_000,
  auth: 10 * 60_000,
  // A retired model or one this account lacks: no use asking again soon.
  not_found: 6 * 60 * 60_000,
};
const MAX_REST_MS = 6 * 60 * 60_000;

const resting = new Map<string, number>();
const restKey = (provider: string, model: string) => `${provider}/${model}`;

export function isResting(provider: string, model: string, now = Date.now()) {
  const until = resting.get(restKey(provider, model));
  return until != null && until > now;
}

function rest(err: ProviderError, now = Date.now()) {
  const base = REST_MS[err.kind];
  if (!base) return;
  const ms = err.retryAfterSec ? Math.min(MAX_REST_MS, err.retryAfterSec * 1000) : base;
  resting.set(restKey(err.provider, err.model), now + ms);
}

export function resetResting() {
  resting.clear();
}

export async function generateWithFallback(
  providers: Provider[],
  order: ProviderName[],
  req: GenerateRequest,
  {
    maxAttempts,
    budgetMs,
    reserve = [],
    now = Date.now,
  }: { maxAttempts: number; budgetMs: number; reserve?: ProviderName[]; now?: () => number }
): Promise<FallbackResult> {
  const started = now();
  const attempts: Attempt[] = [];
  const byName = new Map(providers.filter((p) => p.configured).map((p) => [p.name, p]));

  // One model call; null when it failed (the attempt is recorded).
  const tryModel = async (name: ProviderName, provider: Provider, model: string): Promise<FallbackResult | "auth" | null> => {
    const left = budgetMs - (now() - started);
    const t0 = now();
    try {
      const result = await provider.generate(model, { ...req, timeoutMs: Math.min(req.timeoutMs, left) });
      attempts.push({ provider: name, model, ok: true, latencyMs: now() - t0, keys: (result as { keyLog?: KeyEvent[] }).keyLog });
      return { result, attempts, fellBack: name !== order[0] };
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError(name, model, "unavailable", (err as Error)?.message || String(err));
      // Too large for this model: its limit is learned, so the next request
      // of that size skips it without a call (limits.ts). No rest: a
      // smaller request still fits.
      if (e.kind === "too_large") learnLimit(name, model, e.message, req);
      rest(e, now());
      attempts.push({ provider: name, model, ok: false, kind: e.kind, status: e.status, latencyMs: now() - t0, message: e.message.slice(0, 300), keys: (err as { keyLog?: KeyEvent[] })?.keyLog });
      // A key the provider refuses fails for its other models too.
      return e.kind === "auth" ? "auth" : null;
    }
  };

  main: for (const name of order) {
    if (reserve.includes(name)) continue;
    const provider = byName.get(name);
    if (!provider) continue;
    for (const model of provider.models) {
      if (attempts.length >= maxAttempts) break main;
      if (isResting(name, model, now())) continue;
      if (!fits(name, model, req)) continue;
      if (budgetMs - (now() - started) < 2000) throw new AllProvidersFailed(attempts);
      const r = await tryModel(name, provider, model);
      if (r === "auth") break;
      if (r) return r;
    }
  }
  // The reserve (paid Claude): its first available model, once, outside
  // the attempt limit, if time is left.
  for (const name of order) {
    if (!reserve.includes(name)) continue;
    const provider = byName.get(name);
    const model = provider?.models.find((m) => !isResting(name, m, now()) && fits(name, m, req));
    if (!provider || !model || budgetMs - (now() - started) < 2000) continue;
    const r = await tryModel(name, provider, model);
    if (r && r !== "auth") return r;
  }
  throw new AllProvidersFailed(attempts);
}
