import { fits, learnLimit } from "./limits.ts";
import type { KeyEvent } from "./keys.ts";
import { ProviderError, type FailureKind, type GenerateRequest, type Provider, type ProviderName, type ProviderResult } from "./types.ts";

// Automatic fallback between providers, with a bounded number of attempts.
//
// Each model is tried once per reply. The one exception is an overloaded
// provider (503), because such spikes often last only seconds. The best models
// (`hold`) are asked a second time once all of them have failed, before any
// weaker one; of the others, with `retryPauseMs` set, up to RETRY_MODELS after a
// short pause. There is no other retry loop, so a failing provider never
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
  // Another model answered first (`hedgeMs`): it used a request, but did not fail.
  superseded?: boolean;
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

// Models that hung a moment ago: the next customer's request waits for them
// only a third of the usual time before the next model is asked too.
const slow = new Map<string, number>();
const SLOW_MS = 5 * 60_000;

export function resetResting() {
  slow.clear();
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
    // This provider's models are asked best first, and nobody waits for one that
    // hangs (askInTurn). The first `models` of them are its best: when they are
    // overloaded they are asked again after the pause, before any weaker one, and
    // they have a time limit of their own. A model that has not answered after
    // `hedgeMs` gets company, the next one after `nextMs` more, and so on down to
    // the last; the first answer wins.
    hold?: { provider: ProviderName; models: number; timeoutMs: number; hedgeMs?: number; nextMs?: number };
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

  // One model call: the answer, or how it failed (the attempt is recorded).
  const held = (name: ProviderName, provider: Provider, model: string) => hold?.provider === name && provider.models.indexOf(model) < hold.models;
  const tryModel = async (name: ProviderName, provider: Provider, model: string, sent: GenerateRequest, { keep = 0, retry = false, late = () => false }: { keep?: number; retry?: boolean; late?: () => boolean } = {}): Promise<FallbackResult | FailureKind> => {
    const compact = sent !== req;
    const marks = { ...(compact ? { compact } : {}), ...(retry ? { retry } : {}) };
    const t0 = now();
    try {
      const result = await provider.generate(model, { ...sent, timeoutMs: Math.min(hold && held(name, provider, model) ? hold.timeoutMs : req.timeoutMs, timeLeft(keep)) });
      if (late()) return "timeout";
      attempts.push({ provider: name, model, ok: true, latencyMs: now() - t0, ...marks, keys: (result as { keyLog?: KeyEvent[] }).keyLog });
      return { result, attempts, fellBack: name !== order[0], compact };
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError(name, model, "unavailable", (err as Error)?.message || String(err));
      // Too large for this model: its limit is learned, so the next request
      // of that size skips it without a call (limits.ts). No rest: a
      // smaller request still fits.
      if (e.kind === "too_large") learnLimit(name, model, e.message, sent);
      rest(e, now());
      if (late()) return e.kind;
      attempts.push({ provider: name, model, ok: false, kind: e.kind, status: e.status, latencyMs: now() - t0, message: e.message.slice(0, 300), ...marks, keys: (err as { keyLog?: KeyEvent[] })?.keyLog });
      return e.kind;
    }
  };

  // All models of the `hold` provider, best first; null when none answered.
  // 27 December 2026: helium and hydrogen hung for 22 s each, which used up the
  // whole budget, and customers got no answer while the lite models were free.
  const askInTurn = (name: ProviderName, provider: Provider, keep: number) =>
    new Promise<FallbackResult | null>((resolve) => {
      type Turn = { model: string; retry?: boolean };
      const isBest = (model: string) => held(name, provider, model);
      const busyBefore = (model: string) => isResting(name, model, now());
      const usable = provider.models.filter((m) => requestFor(name, m, req) && (!busyBefore(m) || overloaded.has(restKey(name, m))));
      let best: Turn[] = usable.filter(isBest).map((model) => ({ model }));
      const others = usable.filter((m) => !isBest(m));
      let weaker: Turn[] = [...others.filter((m) => !busyBefore(m)), ...others.filter(busyBefore)].map((model) => ({ model }));
      let busyBest: Turn[] = [];
      let busyWeaker: Turn[] = [];
      const running = new Map<string, number>();
      // The best were given their time: the weaker ones may answer as well.
      let open = false;
      let paused = false;
      let refused = false;
      let done = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const finish = (result: FallbackResult | null) => {
        done = true;
        clearTimeout(timer);
        const late = [...running].map(([model, t0]) => {
          slow.set(restKey(name, model), now() + SLOW_MS);
          return { provider: name, model, ok: false, superseded: true, latencyMs: now() - t0 };
        });
        // The answer stays the last attempt.
        if (late.length) attempts.splice(attempts.length - 1, 0, ...late);
        resolve(result);
      };
      const askAgain = (turns: Turn[]) => {
        paused = true;
        void wait(retryPauseMs).then(() => {
          paused = false;
          best = turns;
          next();
        });
      };
      const next = (waited = false) => {
        if (done || paused) return;
        const time = timeLeft(keep);
        const mayAsk = !refused && time >= MIN_CALL_MS;
        const mayPause = mayAsk && retryPauseMs > 0 && time >= retryPauseMs + MIN_CALL_MS;
        let turn = mayAsk ? best.shift() : undefined;
        if (!turn && mayAsk) {
          const bestRunning = [...running.keys()].some(isBest);
          open ||= waited;
          // One of the best is still writing and has time left.
          if (bestRunning && !open) return;
          if (!bestRunning && busyBest.length && mayPause) {
            const turns = busyBest;
            busyBest = [];
            return askAgain(turns);
          }
          turn = weaker.shift();
          if (!turn && !running.size && busyWeaker.length && mayPause) {
            const turns = busyWeaker.slice(0, RETRY_MODELS);
            busyWeaker = [];
            return askAgain(turns);
          }
        }
        if (turn && !turn.retry && tried >= maxAttempts) turn = undefined;
        if (!turn) {
          if (!running.size) finish(null);
          return;
        }
        const { model, retry = false } = turn;
        if (!retry) tried++;
        const first = !running.size;
        running.set(model, now());
        void tryModel(name, provider, model, requestFor(name, model, req)!, { keep, retry, late: () => done }).then((r) => {
          if (done) return;
          running.delete(model);
          if (typeof r === "object") return finish(r);
          if (r === "timeout") slow.set(restKey(name, model), now() + SLOW_MS);
          // A key the provider refuses fails for its other models too.
          if (r === "auth") refused = true;
          if (r === "unavailable" && !retry) (isBest(model) ? busyBest : busyWeaker).push({ model, retry: true });
          next();
        });
        if (hold?.hedgeMs) {
          const known = (slow.get(restKey(name, model)) || 0) > now();
          clearTimeout(timer);
          timer = setTimeout(() => next(true), known ? hold.hedgeMs / 3 : first ? hold.hedgeMs : hold.nextMs || hold.hedgeMs);
        }
      };
      next();
    });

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
    if (hold?.provider === name) {
      const r = await askInTurn(name, provider, keep);
      if (r) return r;
      continue;
    }
    for (const model of provider.models) {
      if (tried >= maxAttempts) break;
      const sent = requestFor(name, model, req);
      if (!sent) continue;
      if (isResting(name, model, now())) {
        if (overloaded.has(restKey(name, model))) again.push(model);
        continue;
      }
      if (timeLeft(keep) < MIN_CALL_MS) break;
      tried++;
      const r = await tryModel(name, provider, model, sent, { keep });
      if (typeof r === "object") return r;
      // A key the provider refuses fails for its other models too.
      if (r === "auth") {
        refused = true;
        break;
      }
      if (r === "unavailable") {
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
      if (typeof r === "object") return r;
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
    if (typeof r === "object") return r;
  }
  throw new AllProvidersFailed(attempts);
}
