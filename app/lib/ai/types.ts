// Shared types of the central AI assistant.
//
// Everything in app/lib/ai that has no I/O of its own (router, fallback,
// providers with an injected fetch, validator) imports only from this folder,
// so `npm test` runs it with Node's built-in TypeScript support.

import type { BookingState } from "./booking.ts";

export type ProviderName = "gemini" | "groq" | "openrouter" | "claude";

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

// What the assistant answers, from any provider. The same JSON schema is
// sent to both (see schema.ts), so the rest of the code never sees which
// model wrote it.
export const INTENTS = [
  "greeting",
  "tour_info",
  "place_info",
  "hotel_info",
  "transfer_price",
  "trip_planning",
  "booking",
  "company_info",
  // The customer asks for a person (manager, operator, "call me").
  "handoff",
  "out_of_scope",
  "other",
] as const;
export type Intent = (typeof INTENTS)[number];

export interface AssistantReply {
  // ISO 639-1 code of the customer's latest message: ka, en, ru, tr, ar...
  language: string;
  reply: string;
  intent: Intent;
  // The customer needs a person: a booking to confirm, a complaint, a
  // question the sources do not answer, or a price the assistant may not give.
  needsOperator: boolean;
  // Trip details collected so far (booking.ts); website chat only.
  booking?: BookingState;
}

export interface GenerateRequest {
  system: string;
  // Another JSON shape than the customer reply (inbox replies, the manager
  // relay, mail summaries): plain JSON Schema. The parsed object comes back
  // in ProviderResult.json; `out` is then empty.
  schema?: Record<string, unknown>;
  turns: ChatTurn[];
  maxTokens: number;
  timeoutMs: number;
  // The same question with a short prompt, for models whose token limit the
  // full one is over (Groq's free tier; fallback.ts, compact.ts).
  compact?: { system: string; turns: ChatTurn[] };
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderResult {
  out: AssistantReply;
  json?: Record<string, unknown>;
  provider: ProviderName;
  model: string;
  usage: Usage;
  latencyMs: number;
}

export interface Provider {
  name: ProviderName;
  models: string[];
  configured: boolean;
  generate(model: string, req: GenerateRequest): Promise<ProviderResult>;
}

// Why a call failed. Only technical failures exist here: "the sources do
// not say" is an answer (needsOperator), never a reason to try the other
// provider.
export type FailureKind =
  | "not_configured"
  | "timeout"
  | "rate_limit"
  | "unavailable" // 5xx, network
  | "auth" // 401/403: a wrong key; the other provider may still work
  | "bad_request" // 400: this model refused the request
  | "not_found" // 404: no such model (retired, or not on this account)
  | "too_large" // 413: the request is over this model's token limit (Groq free TPM)
  | "invalid_output"; // not the JSON we asked for

export class ProviderError extends Error {
  provider: ProviderName;
  model: string;
  kind: FailureKind;
  status: number | null;
  // Seconds the provider asked us to wait (429 Retry-After), if any.
  retryAfterSec: number | null;

  constructor(
    provider: ProviderName,
    model: string,
    kind: FailureKind,
    message: string,
    { status = null, retryAfterSec = null }: { status?: number | null; retryAfterSec?: number | null } = {}
  ) {
    super(`${provider}/${model} ${kind}${status ? ` ${status}` : ""}: ${message}`);
    this.provider = provider;
    this.model = model;
    this.kind = kind;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export function failureFromStatus(status: number): FailureKind {
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 504) return "timeout";
  if (status === 404) return "not_found";
  if (status === 413) return "too_large";
  if (status >= 500) return "unavailable";
  return "bad_request";
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
