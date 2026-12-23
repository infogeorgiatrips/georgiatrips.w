import type { ChatTurn, ProviderName } from "./types.ts";
import { detectLanguage } from "./language.ts";

// Intelligent Model Router: which provider answers first.
//
// Cost first: the free tiers (Groq for short questions, Gemini for complex
// ones and for Georgian) answer almost everything. Claude, when configured,
// is the paid reserve, or with AI_CLAUDE_ROLE=complex the first choice for
// complex requests only.
//
// Short, one-off questions (opening hours, "do you have a tour to X", a
// greeting) go to Groq: fast and enough for them. Trip planning, long or
// many-part messages and longer dialogues go to Gemini. Only one provider is
// called per reply; the other is the fallback (fallback.ts), never a second
// opinion.

export type Complexity = "simple" | "complex";

export interface RouteDecision {
  complexity: Complexity;
  reason: string;
  order: ProviderName[];
  // Providers in `order` tried only after the others failed (paid Claude).
  reserve: ProviderName[];
}

// Planning words in the site's five languages. "Route" itself is left out:
// most transfer questions name one ("route Batumi – Kutaisi") and are simple.
const PLANNING = new RegExp(
  [
    // en
    "itinerar", "\\bplan", "\\d+\\s*(day|days|night|nights)\\b", "\\bweek", "honeymoon", "what (should|can) we (do|see)", "recommend", "compare", "best way",
    // ka
    "გეგმ", "\\d+\\s*დღ", "კვირ", "რას გვირჩევ", "შეადარ",
    // ru
    "план", "\\d+\\s*(дн|день|дня|ноч)", "недел", "посоветуй", "порекомендуй", "сравни",
    // tr
    "\\d+\\s*(gün|gece)", "hafta", "öner", "karşılaştır",
    // ar
    "برنامج", "خطة", "مسار", "\\d+\\s*(يوم|أيام|ليال)", "أسبوع", "اقترح", "قارن",
  ].join("|"),
  "iu"
);

const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/u;
const LONG_MESSAGE = 280;
const LONG_DIALOGUE = 3; // customer messages so far, this one included

export function classify(turns: ChatTurn[]): { complexity: Complexity; reason: string } {
  const userTurns = turns.filter((t) => t.role === "user");
  const latest = userTurns.at(-1)?.text || "";
  if (PLANNING.test(latest)) return { complexity: "complex", reason: "planning" };
  if (latest.length > LONG_MESSAGE) return { complexity: "complex", reason: "long message" };
  if ((latest.match(/[?？؟]/g) || []).length >= 2) return { complexity: "complex", reason: "several questions" };
  if (userTurns.length >= LONG_DIALOGUE) return { complexity: "complex", reason: "multi-step dialogue" };
  return { complexity: "simple", reason: "short question" };
}

export function route(
  turns: ChatTurn[],
  {
    defaultProvider,
    fallbackEnabled,
    available,
    claudeRole = "fallback",
  }: {
    defaultProvider: "auto" | ProviderName;
    fallbackEnabled: boolean;
    available: ProviderName[];
    claudeRole?: "fallback" | "complex" | "off";
  }
): RouteDecision {
  const { complexity, reason } = classify(turns);
  // Gemini writes Georgian far better than the open models on Groq, so a
  // message in Georgian (script or Latin transliteration) goes to Gemini
  // first; Groq stays the fallback.
  const latest = turns.filter((t) => t.role === "user").at(-1)?.text || "";
  const georgian = GEORGIAN.test(latest) || detectLanguage(latest).code === "ka";
  const free: ProviderName = complexity === "complex" || georgian ? "gemini" : "groq";
  // OpenRouter last: the fewest free requests a day (50).
  const freeOrder: ProviderName[] = [free, free === "gemini" ? "groq" : "gemini", "openrouter"];
  const claudeFirst = claudeRole === "complex" && complexity === "complex";

  let order: ProviderName[];
  if (defaultProvider !== "auto") order = [defaultProvider, ...(["gemini", "groq", "openrouter", "claude"] as ProviderName[]).filter((p) => p !== defaultProvider)];
  else if (claudeFirst) order = ["claude", ...freeOrder];
  else order = [...freeOrder, "claude"];
  order = order.filter((p) => available.includes(p) && (p !== "claude" || claudeRole !== "off"));
  // Without fallback only the first available one is used. If the preferred
  // provider has no key, the next one answers: that is configuration, not
  // a fallback.
  if (!fallbackEnabled) order = order.slice(0, 1);
  // Claude after the free models is a paid reserve: tried only once all of
  // them failed, outside the attempt limit (fallback.ts).
  const reserve: ProviderName[] = order.at(-1) === "claude" && order.length > 1 ? ["claude"] : [];
  return {
    complexity,
    reason:
      defaultProvider !== "auto"
        ? `${reason}; ${defaultProvider} set as default`
        : claudeFirst && order[0] === "claude"
          ? `${reason}; claude for complex`
          : georgian && complexity === "simple"
            ? `${reason}; Georgian`
            : reason,
    order,
    reserve,
  };
}
