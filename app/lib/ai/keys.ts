import { ProviderError, type ProviderName } from "./types.ts";

// Several API keys for one provider. Each free account (a second Google
// account for Gemini, a second Groq account) has a quota of its own, so when
// one key hits its limit (429) or is refused (401/403), the same model is
// asked again with the next key before the fallback moves to another model.
//
// Keys come from the environment: GEMINI_API_KEY, GEMINI_API_KEY_2,
// GEMINI_API_KEY_3 ... or a comma-separated GEMINI_API_KEYS (the same for
// GROQ_ and OPENROUTER_). A key that failed rests for a while (per server instance).

export function keysFrom(env: Record<string, string | undefined>, prefix: string): string[] {
  const values = [env[`${prefix}_API_KEY`], ...String(env[`${prefix}_API_KEYS`] || "").split(",")];
  for (let i = 2; i <= 9; i++) values.push(env[`${prefix}_API_KEY_${i}`]);
  // A broken env import once left values like "KEY=VALUE": not a key.
  return [...new Set(values.map((v) => String(v || "").trim()).filter((v) => v.length >= 8 && !/[=\s]/.test(v)))];
}

export const asKeys = (apiKey: string | string[] | undefined): string[] =>
  (Array.isArray(apiKey) ? apiKey : [apiKey]).map((k) => String(k || "").trim()).filter(Boolean);

// What happened with each key during one model call (the admin panel
// counts requests per key: inboxAi.js recordUsage).
export interface KeyEvent {
  index: number;
  ok: boolean;
  status?: number | null;
  // A daily quota was spent (not a per-minute one).
  daily?: boolean;
  message?: string;
}

const resting = new Map<string, number>();
const RATE_REST_MS = 60_000;
const AUTH_REST_MS = 10 * 60_000;
const MAX_REST_MS = 6 * 60 * 60_000;

export const DAILY = /per[ -]?day|\bRPD\b|\bTPD\b|daily/i;

// Milliseconds to the next midnight in California, when free daily quotas
// (Gemini, Groq) reset.
export function untilDailyReset(now = Date.now()): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(now)
      .map((x) => [x.type, Number(x.value)])
  );
  const elapsed = (((p.hour % 24) * 60 + p.minute) * 60 + p.second) * 1000;
  return Math.max(60_000, 24 * 60 * 60_000 - elapsed);
}

// Daily quotas already known to be spent (the saved usage counts, inboxAi.js),
// so a server instance that has just started goes straight to a free account
// instead of being refused by every spent one first.
export function restSpent(spent: { provider: ProviderName; index: number; model: string }[], now = Date.now()) {
  const until = now + untilDailyReset(now);
  for (const { provider, index, model } of spent) {
    const id = `${provider}#${index}/${model}`;
    resting.set(id, Math.max(resting.get(id) || 0, until));
  }
}

export function resetKeyRest() {
  resting.clear();
}

// Calls `call` with each key in turn until one answers. Only a quota (429)
// or a refused key moves on to the next key; any other failure (the model is
// down, the answer was not JSON, the request is too large) is the model's,
// not the key's, so it goes straight back to the fallback.
export async function withKeys<T>(
  provider: ProviderName,
  keys: string[],
  model: string,
  call: (key: string) => Promise<T>,
  now: () => number = Date.now
): Promise<T> {
  let last: ProviderError | null = null;
  const log: KeyEvent[] = [];
  // Resting keys go last instead of being dropped: with every key resting,
  // the one that rested longest is still worth a try.
  const order = keys
    .map((key, i) => ({ key, i, until: Math.max(resting.get(`${provider}#${i}/${model}`) || 0, resting.get(`${provider}#${i}/*`) || 0) }))
    .sort((a, b) => (a.until > now() ? a.until : 0) - (b.until > now() ? b.until : 0));
  for (const { key, i, until } of order) {
    if (until > now() && last) continue;
    try {
      const result = await call(key);
      log.push({ index: i, ok: true });
      if (result && typeof result === "object") (result as { keyLog?: KeyEvent[] }).keyLog = log;
      return result;
    } catch (err) {
      if (err instanceof ProviderError) {
        log.push({ index: i, ok: false, status: err.status, daily: err.kind === "rate_limit" && DAILY.test(err.message), message: err.message.slice(0, 200) });
        (err as ProviderError & { keyLog?: KeyEvent[] }).keyLog = log;
      }
      if (!(err instanceof ProviderError) || (err.kind !== "rate_limit" && err.kind !== "auth")) throw err;
      // A daily quota spent: this key rests until the quota resets
      // (midnight in California); a per-minute one only for a minute.
      const daily = err.kind === "rate_limit" && DAILY.test(err.message);
      const ms =
        err.kind === "auth"
          ? AUTH_REST_MS
          : daily
            ? untilDailyReset(now())
            : err.retryAfterSec
              ? Math.min(MAX_REST_MS, err.retryAfterSec * 1000)
              : RATE_REST_MS;
      resting.set(err.kind === "auth" ? `${provider}#${i}/*` : `${provider}#${i}/${model}`, now() + ms);
      last = err;
    }
  }
  if (last) throw last;
  throw new ProviderError(provider, model, "not_configured", "no API key");
}
