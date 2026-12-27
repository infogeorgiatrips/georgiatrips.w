import { ProviderError, type ProviderName } from "./types.ts";

// Several API keys for one provider. Each free account (a second Google
// account for Gemini, a second Groq account) has a quota of its own, so when
// one key hits its limit (429) or is refused (401/403), the same model is
// asked again with the next key before the fallback moves to another model.
//
// So the best model is used on every account before any account goes on to
// its next model: account 1 best, account 2 best ..., then account 1 second.
//
// Keys come from the environment: GEMINI_API_KEY, GEMINI_API_KEY_2,
// GEMINI_API_KEY_3 ... or several in one variable, separated by commas or
// spaces. The name is read generously (GEMINI_API_KEY2, GEMINI_KEY_3,
// gemini_api_key_4, API_KEY_GEMINI_2, GEMINI_5, GOOGLE_API_KEY_3), and the
// admin panel names every variable that was found but not used, because a key
// ignored in silence looks like a bug (the same for GROQ_ and OPENROUTER_).
// A key that failed rests for a while (per server instance).

export interface KeySource {
  // The variable's name in Vercel; never its value.
  name: string;
  // "unnamed": holds a Google key, but the name does not say it is Gemini's.
  status: "ok" | "empty" | "invalid" | "duplicate" | "unnamed";
  // Last 4 characters of a key in use.
  end?: string;
  // The variable that already holds the same key.
  sameAs?: string;
}

// Is this variable meant to hold a key of this provider?
const isKeyName = (name: string, prefix: string) => {
  const n = name.toUpperCase();
  if (/MODEL|URL|NEXT_PUBLIC/.test(n)) return false;
  // The names Google's own examples use for a Gemini key.
  if (prefix === "GEMINI" && /^GOOGLE_(GENERATIVE_AI_|GENAI_|AI_|AI_STUDIO_)?(API_?)?KEYS?_?\d*$/.test(n)) return true;
  return n.includes(prefix) && /KEY|API/.test(n.replace(prefix, ""));
};

// Keys of Google AI Studio look like this; Maps and Firebase keys do too.
const GOOGLE_KEY = /^["']?(AIza[\w-]{30,}|AQ\.[\w-]{20,})["']?$/;
// Google keys of the site's other services, never to be used for the AI.
const OTHER_GOOGLE = /NEXT_PUBLIC|FIREBASE|PLACE|MAP|YOUTUBE|CLIENT|OAUTH|SECRET|TOKEN|ANALYTICS|SEARCH|TRANSLATE|PAGESPEED|PSI|CRUX/;
// "GEMINI_2", "GEMINI-3", "GEMNI_KEY": no KEY in the name, or a typing mistake,
// but the value is a Google key.
const nearlyGemini = (name: string) => /GEM+[IE]?N+[IY]|GIMINI|GENIMI|GEMIMI/.test(name.toUpperCase());

function readKeys(env: Record<string, string | undefined>, prefix: string): { keys: string[]; sources: KeySource[] } {
  const main = `${prefix}_API_KEY`;
  // GEMINI_API_KEY is account 1, then by number; names without one are last.
  const place = (n: string) => (n === main ? 0 : Number(/\d+/.exec(n)?.[0] ?? Infinity));
  const names = Object.keys(env)
    .filter((n) => isKeyName(n, prefix) || (prefix === "GEMINI" && nearlyGemini(n) && !OTHER_GOOGLE.test(n.toUpperCase()) && GOOGLE_KEY.test(String(env[n] || "").trim())))
    .sort((a, b) => (place(a) === place(b) ? a.localeCompare(b) : place(a) - place(b)));
  const owner = new Map<string, string>();
  const sources: KeySource[] = [];
  for (const name of names) {
    const parts = String(env[name] || "").split(/[\s,;]+/).map((v) => v.replace(/^["']+|["']+$/g, "")).filter(Boolean);
    if (!parts.length) sources.push({ name, status: "empty" });
    for (const part of parts) {
      // "GEMINI_API_KEY_2=AIza..." pasted whole into the value field.
      const eq = part.indexOf("=");
      const key = eq > 0 && isKeyName(part.slice(0, eq), prefix) ? part.slice(eq + 1) : part;
      if (key.length < 8 || !/^[\w.-]+$/.test(key)) sources.push({ name, status: "invalid" });
      else if (owner.has(key)) sources.push({ name, status: "duplicate", sameAs: owner.get(key) });
      else {
        owner.set(key, name);
        sources.push({ name, status: "ok", end: key.slice(-4) });
      }
    }
  }
  // A Google key under a name that says nothing about Gemini: shown, not used.
  if (prefix === "GEMINI") {
    for (const [name, value] of Object.entries(env)) {
      const key = String(value || "").trim().replace(/^["']+|["']+$/g, "");
      if (!names.includes(name) && !OTHER_GOOGLE.test(name.toUpperCase()) && GOOGLE_KEY.test(key) && !owner.has(key)) sources.push({ name, status: "unnamed", end: key.slice(-4) });
    }
  }
  return { keys: [...owner.keys()], sources };
}

export const keysFrom = (env: Record<string, string | undefined>, prefix: string): string[] => readKeys(env, prefix).keys;

// Where the keys came from, for the admin panel.
export const keySources = (env: Record<string, string | undefined>, prefix: string): KeySource[] => readKeys(env, prefix).sources;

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
