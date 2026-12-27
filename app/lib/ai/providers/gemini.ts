import { NO_REPLY, REPLY_JSON_SCHEMA, parseJson, parseReply } from "../schema.ts";
import {
  ProviderError,
  failureFromStatus,
  type FetchLike,
  type GenerateRequest,
  type Provider,
  type ProviderResult,
} from "../types.ts";
import { asKeys, withKeys } from "../keys.ts";

// Google Gemini over REST (the same API inboxAi.js uses), one model per call.
// Gemini caches a repeated prompt prefix by itself (implicit caching), so the
// system prompt is always sent first and unchanged between turns; explicit
// context caching bills storage by the hour and is not worth it for a prompt
// this size.

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const THINKING_TOKENS = 1500;

export function createGeminiProvider({
  apiKey,
  models,
  thinkingLevel = "minimal",
  fetchImpl = fetch,
}: {
  // One key, or several: each Google account has a free quota of its own
  // (keys.ts), so a second account answers when the first one's is spent.
  apiKey: string | string[];
  models: string[];
  thinkingLevel?: string;
  fetchImpl?: FetchLike;
}): Provider {
  const keys = asKeys(apiKey);
  return {
    name: "gemini",
    models,
    configured: keys.length > 0 && models.length > 0,
    generate: (model: string, req: GenerateRequest) => withKeys("gemini", keys, model, (key) => generateWith(key, model, req)),
  };

  async function generateWith(apiKey: string, model: string, req: GenerateRequest): Promise<ProviderResult> {
      const started = Date.now();
      // Flash-Lite answers well with minimal thinking; the full models write
      // better with a little ("low"; gemini-4-hydrogen refuses "minimal").
      const level = thinkingLevel === "minimal" && !/lite/i.test(model) ? "low" : thinkingLevel;
      const contents = req.turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] }));
      // Gemini wants the conversation to start with the user.
      while (contents[0]?.role === "model") contents.shift();

      let res: Response;
      try {
        res = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: req.system }] },
            contents,
            generationConfig: {
              // Thinking counts against the limit: room for it, so the
              // JSON is not cut in the middle.
              maxOutputTokens: req.maxTokens + (level === "minimal" ? 0 : THINKING_TOKENS),
              temperature: 0.4,
              thinkingConfig: { thinkingLevel: level },
              responseMimeType: "application/json",
              responseJsonSchema: req.schema || REPLY_JSON_SCHEMA,
            },
          }),
          signal: AbortSignal.timeout(req.timeoutMs),
        });
      } catch (err) {
        const e = err as Error;
        const timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
        throw new ProviderError("gemini", model, timedOut ? "timeout" : "unavailable", e?.message || "network error");
      }

      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) {
        // Which quota is spent stands only in the details ("...PerDay..."): the
        // message says "limit: 20" for a daily and a per-minute one alike.
        const details: any[] = Array.isArray(data?.error?.details) ? data.error.details : [];
        const quotas = [...new Set(details.flatMap((d) => (d?.violations || []).filter((v: any) => v?.quotaId).map((v: any) => `${v.quotaId}${v.quotaValue ? ` limit: ${v.quotaValue}` : ""}`)))].join(", ");
        const delay = Number.parseFloat(details.find((d) => d?.retryDelay)?.retryDelay) || 0;
        const retryAfter = Number(res.headers.get("retry-after")) || Math.ceil(delay) || null;
        const message = String(data?.error?.message || res.statusText).trim();
        throw new ProviderError("gemini", model, failureFromStatus(res.status), quotas ? `[${quotas}] ${message}` : message, {
          status: res.status,
          retryAfterSec: retryAfter,
        });
      }
      const candidate = data?.candidates?.[0];
      // Thought summaries, if any, are not part of the answer.
      const text = (candidate?.content?.parts || [])
        .filter((p: any) => !p.thought)
        .map((p: any) => p.text || "")
        .join("");
      const json = req.schema ? parseJson(text) : null;
      const out = req.schema ? (json ? NO_REPLY : null) : parseReply(text);
      if (!out) {
        const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || "no JSON";
        throw new ProviderError("gemini", model, "invalid_output", String(reason));
      }
      const usage = data?.usageMetadata || {};
      return {
        out,
        ...(json ? { json } : {}),
        provider: "gemini",
        model,
        usage: {
          inputTokens: Number(usage.promptTokenCount) || 0,
          outputTokens: (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0),
        },
        latencyMs: Date.now() - started,
      };
  }
}
