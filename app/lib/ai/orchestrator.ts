import "server-only";
import { SITE_URL } from "../siteConfig";
import { EMAIL, PHONE_DISPLAY, WA_LINK } from "../shared";
import { sendTelegram } from "../server/notifyBooking";
import { readConfig, type AiConfig } from "./config.ts";
import { generateWithFallback, AllProvidersFailed, type Attempt } from "./fallback.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { configFor, providersFor } from "./json.ts";
import { knowledgeFor } from "./knowledge.ts";
import { cacheable, quickReply, ReplyCache } from "./quick.ts";
import { mixedScript, polish } from "./polish.ts";
import { route } from "./router.ts";
import { loadSession, recordEvent, saveTurns, type StoredBooking } from "./store.ts";
import { bookingKey, handoffSummary, isComplete, isEmptyBooking, mergeBooking, whatsappHandoffLink, type BookingState } from "./booking.ts";
import { detectLanguage, dirFor, replyMatchesLanguage } from "./language.ts";
import type { AssistantReply, ChatTurn, Provider, ProviderName } from "./types.ts";
import { operatorMessage, validateReply, type ValidationIssue } from "./validator.ts";

// AI Orchestrator: one customer message in, one checked reply out.
//
//   context + booking state (Neon) → language detection → knowledge →
//   router → provider with fallback (Claude as paid reserve) → validator →
//   language check (one retry at most) → booking merge → save turns and the
//   analytics event
//
// Knowledge comes from knowledge.ts: the chunks of company data (tours,
// places, hotels, transfer prices, published knowledge-base entries) that
// match the conversation. The validator checks the reply against exactly
// that text, so a price the model was not shown is never let through.

export const MAX_MESSAGE_CHARS = 1000;
// Turns sent to the model: enough for a booking dialogue, few tokens.
const CONTEXT_TURNS = 10;
const TURN_CHARS = 1500;

export interface AnswerInput {
  sessionId: string;
  message: string;
  locale?: string;
  channel?: string;
}

export interface AnswerOutput {
  reply: string;
  language: string;
  intent: AssistantReply["intent"] | "unavailable";
  needsOperator: boolean;
  // WhatsApp link; with the trip details pre-filled when there are any.
  whatsapp: string;
  // Text direction of the reply, for the chat UI (Arabic, Hebrew: rtl).
  dir: "rtl" | "ltr";
  // What the customer told us about the trip so far (no contact details).
  booking: { summary: string; complete: boolean } | null;
  // For the admin test panel and logs; never shown to customers.
  meta: {
    // "ai": a model answered; "quick" / "cache": no AI call (quick.ts).
    source: "ai" | "quick" | "cache" | "none";
    detectedLanguage: string;
    languageRetry: boolean;
    provider: ProviderName | null;
    model: string | null;
    complexity: string;
    routeReason: string;
    fellBack: boolean;
    issues: ValidationIssue[];
    attempts: Attempt[];
    // Which knowledge chunks the model was given (score -1: always included).
    knowledge: { id: string; kind: string; score: number }[];
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
  };
}

// Per server instance; lost on a cold start, which only costs one AI call.
const replyCache = new ReplyCache();

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

// Shown when no provider answered: the customer still gets a way forward, and
// the team does answer there.
const UNAVAILABLE: Record<string, string> = {
  en: "Thank you for your question! Our team will be happy to answer it on WhatsApp: just send us a message there.",
  ka: "გმადლობთ შეკითხვისთვის! მოგვწერეთ WhatsApp-ზე და ჩვენი გუნდი სიამოვნებით გიპასუხებთ.",
  ru: "Спасибо за вопрос! Напишите нам в WhatsApp, и наша команда с удовольствием Вам ответит.",
  tr: "Sorunuz için teşekkürler! Bize WhatsApp'tan yazın, ekibimiz size memnuniyetle yanıt verecek.",
  ar: "شكرًا لسؤالكم! راسلونا عبر واتساب وسيسعد فريقنا بالرد عليكم.",
};

export async function answer(input: AnswerInput, config: AiConfig = readConfig()): Promise<AnswerOutput> {
  const started = Date.now();
  const message = clip(input.message.trim(), MAX_MESSAGE_CHARS);
  const channel = input.channel || "web";

  const session = await loadSession(input.sessionId).catch((err) => {
    console.error("[ai] context not loaded:", err?.message || err);
    return { turns: [] as ChatTurn[], booking: { state: null, notifiedKey: "" } as StoredBooking };
  });
  const history = session.turns;
  const detected = detectLanguage(message);
  const turns: ChatTurn[] = [
    ...history.slice(-CONTEXT_TURNS).map((t) => ({ role: t.role, text: clip(String(t.text || ""), TURN_CHARS) })),
    { role: "user", text: message },
  ];
  const blankMeta = (source: AnswerOutput["meta"]["source"]): AnswerOutput["meta"] => ({
    source,
    detectedLanguage: detected.code,
    languageRetry: false,
    provider: null,
    model: null,
    complexity: "simple",
    routeReason: source,
    fellBack: false,
    issues: [],
    attempts: [],
    knowledge: [],
    latencyMs: Date.now() - started,
    inputTokens: 0,
    outputTokens: 0,
  });
  let booking: BookingState | null = session.booking.state;
  const handoff = (needsOperator: boolean) => ({
    whatsapp: needsOperator ? whatsappHandoffLink(WA_LINK, booking) : WA_LINK,
    booking: booking && !isEmptyBooking(booking) ? { summary: handoffSummary(booking), complete: isComplete(booking) } : null,
  });
  const fromReply = (r: AssistantReply, meta: AnswerOutput["meta"]): AnswerOutput => ({
    reply: r.reply,
    language: r.language,
    intent: r.intent,
    needsOperator: r.needsOperator,
    dir: dirFor(r.language),
    ...handoff(r.needsOperator),
    meta,
  });

  let out: AnswerOutput | null = null;
  const quick = quickReply(message);
  if (quick) out = fromReply(quick, blankMeta("quick"));

  const retrieved = out
    ? { text: "", chunks: [] as { id: string; kind: string; score: number }[] }
    : await knowledgeFor(turns).catch((err: Error) => {
    console.error("[ai] knowledge not loaded:", err?.message || err);
    return { text: "", chunks: [] as { id: string; kind: string; score: number }[] };
  });
  const knowledge = retrieved.text;
  const cacheKey = !out && knowledge && cacheable(turns) ? replyCache.key(message, knowledge, input.locale) : "";
  const cached = cacheKey ? replyCache.get(cacheKey) : null;
  if (cached) out = fromReply(cached, { ...blankMeta("cache"), knowledge: retrieved.chunks });

  const providers = providersFor(configFor(turns, config));
  const decision = route(turns, {
    defaultProvider: config.defaultProvider,
    fallbackEnabled: config.fallbackEnabled,
    available: providers.filter((p) => p.configured).map((p) => p.name),
    claudeRole: config.claudeRole,
  });
  const system = buildSystemPrompt({
    knowledge,
    whatsappLink: WA_LINK,
    siteUrl: SITE_URL,
    phone: PHONE_DISPLAY,
    email: EMAIL,
    pageLocale: input.locale,
    detectedLanguage: detected.confident ? detected.code : "",
    booking,
  });

  if (!out) try {
    const req = { system, turns, maxTokens: config.maxTokens, timeoutMs: config.timeoutMs };
    const opts = { maxAttempts: config.maxAttempts, budgetMs: config.budgetMs, reserve: decision.reserve };
    let { result, attempts, fellBack } = await generateWithFallback(providers, decision.order, req, opts);
    let usage = { ...result.usage };
    // Written in another script than the customer's (an Arabic question
    // answered in English): ask once more, if there is time. Only when the
    // script settles the language for certain.
    let languageRetry = false;
    if (detected.confident && !replyMatchesLanguage(result.out.reply, detected.code) && Date.now() - started < config.budgetMs / 2) {
      languageRetry = true;
      const again = await generateWithFallback(
        providers,
        decision.order,
        { ...req, system: `${system}\n\nThe customer wrote in language "${detected.code}". Your reply MUST be written entirely in that language and its script.` },
        { ...opts, maxAttempts: 1, budgetMs: Math.max(3000, config.budgetMs - (Date.now() - started)) }
      ).catch(() => null);
      if (again) {
        attempts = [...attempts, ...again.attempts];
        usage = { inputTokens: usage.inputTokens + again.result.usage.inputTokens, outputTokens: usage.outputTokens + again.result.usage.outputTokens };
        if (replyMatchesLanguage(again.result.out.reply, detected.code)) {
          result = again.result;
          fellBack = fellBack || again.fellBack;
        }
      }
    }
    const checked = validateReply(result.out, [knowledge]);
    if (!checked.ok) console.warn("[ai] reply replaced:", checked.issues.join(", "), checked.unverifiedAmounts);
    checked.reply.reply = polish(checked.reply.reply);
    if (mixedScript(checked.reply.reply)) console.warn("[ai] mixed scripts in reply:", checked.reply.reply.slice(0, 200));
    // The trip details: what we knew, plus what this reply adds or changes.
    booking = mergeBooking(booking, result.out.booking || null);
    if (isComplete(booking)) checked.reply.needsOperator = true;
    const { booking: _b, ...cacheable_ } = checked.reply;
    if (cacheKey && checked.ok && checked.reply.intent !== "booking" && isEmptyBooking(booking)) replyCache.set(cacheKey, cacheable_);
    out = {
      reply: checked.reply.reply,
      language: checked.reply.language,
      intent: checked.reply.intent,
      needsOperator: checked.reply.needsOperator,
      dir: dirFor(checked.reply.language),
      ...handoff(checked.reply.needsOperator),
      meta: {
        source: "ai",
        detectedLanguage: detected.code,
        languageRetry,
        provider: result.provider,
        model: result.model,
        complexity: decision.complexity,
        routeReason: decision.reason,
        fellBack,
        issues: checked.issues,
        attempts,
        knowledge: retrieved.chunks,
        latencyMs: Date.now() - started,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      },
    };
  } catch (err) {
    const attempts = err instanceof AllProvidersFailed ? err.attempts : [];
    console.error("[ai] no provider answered:", (err as Error)?.message || err, attempts.map((a) => a.message).filter(Boolean));
    // The customer's own language when the script tells it, else the page's.
    const lang = (UNAVAILABLE[detected.code] ? detected.code : input.locale || "en").slice(0, 2);
    out = {
      reply: UNAVAILABLE[lang] || UNAVAILABLE.en,
      language: lang,
      intent: "unavailable",
      needsOperator: true,
      dir: dirFor(lang),
      ...handoff(true),
      meta: {
        source: "none",
        detectedLanguage: detected.code,
        languageRetry: false,
        provider: null,
        model: null,
        complexity: decision.complexity,
        routeReason: decision.reason,
        fellBack: false,
        issues: [],
        attempts,
        knowledge: retrieved.chunks,
        latencyMs: Date.now() - started,
        inputTokens: 0,
        outputTokens: 0,
      },
    };
  }

  if (!out) throw new Error("unreachable");
  console.info(
    `[ai] ${out.meta.source} ${out.meta.provider || "-"}/${out.meta.model || "-"} ${out.meta.complexity} in=${out.meta.inputTokens} out=${out.meta.outputTokens}` +
      ` ${out.meta.latencyMs}ms chunks=${out.meta.knowledge.map((k) => k.id).join(",")}${out.meta.issues.length ? ` issues=${out.meta.issues}` : ""}`
  );

  // A complete request with a contact goes to the team once (Telegram),
  // never from the admin's test chat; the same request is not sent twice.
  let notifiedKey = session.booking.notifiedKey;
  const key = booking && isComplete(booking) && booking.contact ? bookingKey(booking) : "";
  const notify = key && key !== notifiedKey && channel !== "admin_test" && booking
    ? sendTelegram(
        `💬 მოთხოვნა საიტის ჩატიდან (AI)\n${handoffSummary(booking)}\nკონტაქტი: ${booking.contact}\nენა: ${out.language}\n\nდაადასტურეთ კლიენტთან WhatsApp-ით ან ტელეფონით.`,
        "ai-chat"
      ).then((sent) => {
        if (sent) notifiedKey = key;
      })
    : Promise.resolve();
  await notify.catch((err) => console.error("[ai] team not notified:", err?.message || err));

  // Saving never blocks or breaks the reply.
  const answered = out.meta.source !== "none";
  await Promise.allSettled([
    answered
      ? saveTurns(input.sessionId, [...history, { role: "user", text: message }, { role: "assistant", text: out.reply }], 2, {
          channel,
          locale: input.locale || "",
          booking: booking ? { state: booking, notifiedKey } : null,
        })
      : Promise.resolve(),
    recordEvent({
      sessionId: input.sessionId,
      channel,
      provider: out.meta.provider,
      model: out.meta.model,
      ok: answered,
      fellBack: out.meta.fellBack,
      complexity: out.meta.complexity,
      routeReason: out.meta.routeReason,
      intent: out.intent,
      language: out.language,
      needsOperator: out.needsOperator,
      issues: out.meta.issues,
      inputTokens: out.meta.inputTokens,
      outputTokens: out.meta.outputTokens,
      latencyMs: out.meta.latencyMs,
      attempts: out.meta.attempts,
      question: message,
    }),
  ]).then((results) => {
    for (const r of results) if (r.status === "rejected") console.error("[ai] not saved:", r.reason?.message || r.reason);
  });
  return out;
}

export { operatorMessage };
