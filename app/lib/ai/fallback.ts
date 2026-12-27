import { fits, learnLimit } from "./limits.ts";
import type { KeyEvent } from "./keys.ts";
import { ProviderError, type FailureKind, type GenerateRequest, type Provider, type ProviderName, type ProviderResult } from "./types.ts";

// Automatic fallback between providers, with a bounded number of attempts.
//
// Each model is tried once per reply. The one exception is an overloaded
// provider (503): the best models (`hold`) are asked again at once, and with `retryPauseMs` set, up to RETRY_MODELS of its models
// are asked a second time after a short pause, because such spikes often last
// only seconds. There is no other retry loop, so a failing provider never
// multiplies requests. A model that failed for a technical reason rests for a
// while (per server instance), so the next visitors go straight to the one
// that works.
//
// A model the full prompt is too large for gets the short one instead
// (GenerateRequest.compact), when the caller wrote one.

export interface Attempt {
  provider: ProviderName;
  model: string;
  ok: boolean;
  kind?: FailureKind;
  status?: number | null;
  latencyMs: number;
  message?: string;
  // Asked with the short prompt.
  compact?: boolean;
  // The second try of an overloaded model.
  retry?: boolean;
  // Which API keys were tried (keys.ts), for the per-account usage panel.
  keys?: KeyEvent[];
}

export interface FallbackResult {
  result: ProviderResult;
  attempts: Attempt[];
  // Answered by a provider other than the router's first choice.
  fellBack: boolean;
  // Written from the short prompt, with less company data.
  compact: boolean;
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

// Models of one overloaded provider asked a second time.
const RETRY_MODELS = 2;
// A model call with less time than this is not worth starting.
const MIN_CALL_MS = 2000;

const resting = new Map<string, number>();
// Those of them that rest only because they were overloaded.
const overloaded = new Set<string>();
const restKey = (provider: string, model: string) => `${provider}/${model}`;

export function isResting(provider: string, model: string, now = Date.now()) {
  const until = resting.get(restKey(provider, model));
  return until != null && until > now;
}

function rest(err: ProviderError, now = Date.now()) {
  const base = REST_MS[err.kind];
  if (!base) return;
  const ms = err.retryAfterSec ? Math.min(MAX_REST_MS, err.retryAfterSec * 1000) : base;
  const key = restKey(err.provider, err.model);
  resting.set(key, now + ms);
  if (err.kind === "unavailable") overloaded.add(key);
  else overloaded.delete(key);
}

export function resetResting() {
  resting.clear();
  overloaded.clear();
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// The request as this model can take it: in full, short, or not at all.
function requestFor(name: ProviderName, model: string, req: GenerateRequest): GenerateRequest | null {
  if (fits(name, model, req)) return req;
  if (!req.compact) return null;
  const short = { ...req, ...req.compact, compact: undefined };
  return fits(name, model, short) ? short : null;
}

export async function generateWithFallback(
  providers: Provider[],
  order: ProviderName[],
  req: GenerateRequest,
  {
    maxAttempts,
    budgetMs,
    reserve = [],
    retryPauseMs = 0,
    keepForNextMs = 0,
    hold,
    now = Date.now,
    wait = sleep,
  }: {
    maxAttempts: number;
    budgetMs: number;
    reserve?: ProviderName[];
    // Pause before overloaded models are asked again; 0: never asked again.
    retryPauseMs?: number;
    // Time a provider leaves for the ones after it, so slow timeouts of the
    // first never use up the whole budget.
    keepForNextMs?: number;
    // The first `models` of this provider (its best) are not left at the first
    // 503: each is asked again after the pause before a weaker one, does not
    // rest for it, and has a time limit of its own.
    hold?: { provider: ProviderName; models: number; timeoutMs: number };
    now?: () => number;
    wait?: (ms: number) => Promise<void>;
  }
): Promise<FallbackResult> {
  const started = now();
  const attempts: Attempt[] = [];
  const byName = new Map(providers.filter((p) => p.configured).map((p) => [p.name, p]));

  // Time left for a call, after what is kept for the providers behind it.
  const timeLeft = (keep = 0) => budgetMs - (now() - started) - keep;
  // Does any provider after this one have a model that could answer now?
  const keepAfter = (name: ProviderName) =>
    keepForNextMs &&
    order.slice(order.indexOf(name) + 1).some((n) => byName.get(n)?.models.some((m) => !isResting(n, m, now()) && requestFor(n, m, req)))
      ? keepForNextMs
      : 0;

  // One model call; null when it failed (the attempt is recorded).
  const held = (name: ProviderName, provider: Provider, model: string) => hold?.provider === name && provider.models.indexOf(model) < hold.models;
  const tryModel = async (name: ProviderName, provider: Provider, model: string, sent: GenerateRequest, { keep = 0, retry = false } = {}): Promise<FallbackResult | "auth" | null> => {
    const compact = sent !== req;
    const marks = { ...(compact ? { compact } : {}), ...(retry ? { retry } : {}) };
    const t0 = now();
    try {
      const result = await provider.generate(model, { ...sent, timeoutMs: Math.min(hold && held(name, provider, model) ? hold.timeoutMs : req.timeoutMs, timeLeft(keep)) });
      attempts.push({ provider: name, model, ok: true, latencyMs: now() - t0, ...marks, keys: (result as { keyLog?: KeyEvent[] }).keyLog });
      return { result, attempts, fellBack: name !== order[0], compact };
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError(name, model, "unavailable", (err as Error)?.message || String(err));
      // Too large for this model: its limit is learned, so the next request
      // of that size skips it without a call (limits.ts). No rest: a
      // smaller request still fits.
      if (e.kind === "too_large") learnLimit(name, model, e.message, sent);
      rest(e, now());
      attempts.push({ provider: name, model, ok: false, kind: e.kind, status: e.status, latencyMs: now() - t0, message: e.message.slice(0, 300), ...marks, keys: (err as { keyLog?: KeyEvent[] })?.keyLog });
      // A key the provider refuses fails for its other models too.
      return e.kind === "auth" ? "auth" : null;
    }
  };

  let tried = 0;
  for (const name of order) {
    if (reserve.includes(name)) continue;
    const provider = byName.get(name);
    if (!provider) continue;
    const keep = keepAfter(name);
    // Overloaded models: just now, or a moment ago for another customer.
    const again: string[] = [];
    let failedNow = false;
    let refused = false;
    for (const model of provider.models) {
      if (tried >= maxAttempts) break;
      const sent = requestFor(name, model, req);
      if (!sent) continue;
      const best = held(name, provider, model);
      if (isResting(name, model, now())) {
        const busy = overloaded.has(restKey(name, model));
        if (busy && !best) again.push(model);
        if (!busy || !best) continue;
      }
      if (timeLeft(keep) < MIN_CALL_MS) break;
      tried++;
      let r = await tryModel(name, provider, model, sent, { keep });
      if (!r && best && retryPauseMs && attempts.at(-1)?.kind === "unavailable" && timeLeft(keep) >= retryPauseMs + MIN_CALL_MS) {
        await wait(retryPauseMs);
        r = await tryModel(name, provider, model, sent, { keep, retry: true });
        if (!r) continue;
      }
      if (r === "auth") {
        refused = true;
        break;
      }
      if (r) return r;
      if (attempts.at(-1)?.kind === "unavailable") {
        again.push(model);
        failedNow = true;
      }
    }
    if (!retryPauseMs || refused || !again.length) continue;
    const pause = failedNow ? retryPauseMs : 0;
    if (timeLeft(keep) < pause + MIN_CALL_MS) continue;
    if (pause) await wait(pause);
    for (const model of again.slice(0, RETRY_MODELS)) {
      const sent = requestFor(name, model, req);
      if (!sent || timeLeft(keep) < MIN_CALL_MS) break;
      const r = await tryModel(name, provider, model, sent, { keep, retry: true });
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
    if (!provider || !model || timeLeft() < MIN_CALL_MS) continue;
    const r = await tryModel(name, provider, model, req);
    if (r && r !== "auth") return r;
  }
  throw new AllProvidersFailed(attempts);
}
