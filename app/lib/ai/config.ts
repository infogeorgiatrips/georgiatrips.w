import type { ProviderName } from "./types.ts";
import { keysFrom } from "./keys.ts";

// All assistant settings come from environment variables (Vercel → Settings →
// Environment Variables), so models can change without a deploy of new code.
// Keys are read only on the server and never sent to the browser.

export interface AiConfig {
  // The public chat API. The site has no chat window for visitors, so it is
  // off unless AI_PUBLIC_CHAT=1: open, it only let bots spend the free AI
  // quota the inbox assistant needs. The admin test chat always works.
  enabled: boolean;
  geminiKey: string;
  groqKey: string;
  // Every key, the first one included: GEMINI_API_KEY, GEMINI_API_KEY_2 ...
  // (a second free account answers when the first one's quota is spent).
  geminiKeys: string[];
  groqKeys: string[];
  // Optional: free models of other companies (providers/openrouter.ts).
  openrouterKeys: string[];
  // Optional, paid: Anthropic Claude (providers/claude.ts).
  claudeKey: string;
  claudeModels: string[];
  // "fallback": only when every free model failed (default);
  // "complex": first for complex requests, then the free ones;
  // "off": never, even with a key.
  claudeRole: "fallback" | "complex" | "off";
  claudeEffort: "low" | "medium" | "high";
  // Tried in order; each free-tier model has a quota of its own.
  geminiModels: string[];
  groqModels: string[];
  openrouterModels: string[];
  geminiThinkingLevel: string;
  // "auto": the router decides; "gemini" / "groq": that one always first.
  defaultProvider: "auto" | ProviderName;
  fallbackEnabled: boolean;
  timeoutMs: number;
  maxTokens: number;
  maxAttempts: number;
  // All attempts of one reply together stop here.
  budgetMs: number;
}

// A model ID such as "gemini-3.5-flash-lite" or "openai/gpt-oss-20b". A broken
// Vercel env import once left values like "KEY=VALUE"; those are ignored.
const MODEL_ID = /^[a-z0-9][a-z0-9._:/-]*$/i;

// Names that no longer answer, also when they are still in a Vercel variable:
// "" drops the model, a name replaces it. Shut down by Groq in July and
// August 2026; Google answers gemini-3.5-flash with gemini-3.6-flash.
const RETIRED: Record<string, string> = {
  "meta-llama/llama-4-scout-17b-16e-instruct": "",
  "llama-3.3-70b-versatile": "",
  "llama-3.1-8b-instant": "",
  "qwen/qwen3-32b": "",
  "gemini-3.5-flash": "gemini-3.6-flash",
};

// Google's free models, the most capable first (Google's own upgrade path,
// December 2026: Hydrogen and 3.6 Flash → Helium; 3.1 Flash-Lite → 3.5). Each
// is asked on every account before the next one gets a turn (keys.ts).
const GEMINI_BEST_FIRST = ["gemini-helium", "gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

// The order holds whatever the Vercel variables list first, and the best
// models are always in it: an old variable once put weaker models before them.
// A model the list does not know goes first only when it is newer than all of
// these; an older or a "lite" one waits behind the full models.
const LITE_FROM = GEMINI_BEST_FIRST.findIndex((m) => m.includes("lite"));
const rank = (model: string) => {
  const known = GEMINI_BEST_FIRST.indexOf(model);
  if (known >= 0) return known;
  const version = Number(/gemini-(\d+(?:\.\d+)?)/.exec(model)?.[1] ?? Infinity);
  return version > 4 && !model.includes("lite") ? -1 : LITE_FROM - 0.5;
};
const bestFirst = (models: string[]) => [...new Set([...models, ...GEMINI_BEST_FIRST])].sort((a, b) => rank(a) - rank(b));

const list = (value: string | undefined, fallback: string[]) => {
  const items = String(value || "")
    .split(",")
    .map((s) => s.trim())
    .map((s) => RETIRED[s] ?? s)
    .filter((s) => MODEL_ID.test(s));
  return items.length ? items : fallback;
};

const int = (value: string | undefined, fallback: number, min: number, max: number) => {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function readConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const provider = String(env.AI_DEFAULT_PROVIDER || "auto").toLowerCase();
  return {
    enabled: env.AI_PUBLIC_CHAT === "1",
    geminiKey: keysFrom(env, "GEMINI")[0] || "",
    groqKey: keysFrom(env, "GROQ")[0] || "",
    geminiKeys: keysFrom(env, "GEMINI"),
    groqKeys: keysFrom(env, "GROQ"),
    openrouterKeys: keysFrom(env, "OPENROUTER"),
    claudeKey: env.ANTHROPIC_API_KEY || "",
    claudeModels: list(env.ANTHROPIC_MODEL, ["claude-opus-5-5"]),
    claudeRole: env.AI_CLAUDE_ROLE === "complex" || env.AI_CLAUDE_ROLE === "off" ? env.AI_CLAUDE_ROLE : "fallback",
    claudeEffort: env.AI_CLAUDE_EFFORT === "medium" || env.AI_CLAUDE_EFFORT === "high" ? env.AI_CLAUDE_EFFORT : "low",
    // GEMINI_MODEL is shared with the inbox assistant (inboxAi.js).
    // All free of charge and stable (ai.google.dev pricing, December 2026).
    // On the free tier each one has a quota of its own, and one is often
    // overloaded (503) while another answers. gemini-3.8-flash is left out:
    // it is free only until 31 December 2026.
    geminiModels: bestFirst([...list(env.GEMINI_MODEL, []), ...list(env.GEMINI_FALLBACK_MODELS, [])]),
    // Free on Groq, each with its own daily quota (console.groq.com →
    // Settings → Limits). A model Groq has retired answers 404 and rests
    // for hours (fallback.ts), so a stale name costs one request.
    groqModels: [
      ...new Set([
        ...list(env.GROQ_MODEL, ["openai/gpt-oss-120b"]),
        ...list(env.GROQ_FALLBACK_MODELS, ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]),
      ]),
    ],
    // Free on OpenRouter; both take long prompts and JSON mode.
    openrouterModels: list(env.OPENROUTER_MODELS, ["google/gemma-4-31b-it:free", "z-ai/glm-5.3:free"]),
    geminiThinkingLevel: env.GEMINI_THINKING_LEVEL || "minimal",
    defaultProvider: provider === "gemini" || provider === "groq" || provider === "openrouter" || provider === "claude" ? provider : "auto",
    fallbackEnabled: env.AI_FALLBACK_ENABLED !== "0" && env.AI_FALLBACK_ENABLED !== "false",
    timeoutMs: int(env.AI_TIMEOUT, 15000, 2000, 30000),
    maxTokens: int(env.AI_MAX_TOKENS, 700, 100, 4000),
    maxAttempts: int(env.AI_MAX_ATTEMPTS, 3, 1, 6),
    budgetMs: 25000,
  };
}
