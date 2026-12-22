import { neon } from "@neondatabase/serverless";
import type { ChatTurn } from "./types.ts";
import type { BookingState } from "./booking.ts";

// The assistant's own tables in the existing Neon database (DATABASE_URL, the
// same one the inbox uses). Firestore is kept for the site's content: its
// free plan allows 50k reads a day, and chats write on every message.
//
//   ai_sessions  one web chat: its recent turns (the conversation context)
//   ai_events    one row per reply: provider, model, attempts, tokens,
//                fallback, validator issues; AI Analytics reads these
//
// Tables are created on first use, like inboxStore.js does.

const SCHEMA = [
  `create table if not exists ai_sessions (
    id text primary key,
    channel text not null default 'web',
    turns jsonb not null default '[]'::jsonb,
    turn_count integer not null default 0,
    locale text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists ai_sessions_updated on ai_sessions (updated_at)`,
  // Trip details collected in the chat (booking.ts); added Dec 2026, so
  // older tables get the column here (non-destructive).
  `alter table ai_sessions add column if not exists booking jsonb`,
  `create table if not exists ai_events (
    id bigserial primary key,
    at timestamptz not null default now(),
    session_id text,
    channel text not null default 'web',
    provider text,
    model text,
    ok boolean not null,
    fell_back boolean not null default false,
    complexity text,
    route_reason text,
    intent text,
    language text,
    needs_operator boolean,
    issues text[],
    input_tokens integer not null default 0,
    output_tokens integer not null default 0,
    latency_ms integer,
    attempts jsonb not null default '[]'::jsonb,
    question text
  )`,
  `create index if not exists ai_events_at on ai_events (at desc)`,
];

// Turns kept per session; older ones are dropped (context optimization: the
// model sees the recent conversation, not all of it).
export const MAX_STORED_TURNS = 20;

type Sql = ReturnType<typeof neon>;
let client: Sql | null = null;
let schemaReady: Promise<unknown> | null = null;

async function db(): Promise<Sql> {
  if (!client) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    client = neon(process.env.DATABASE_URL);
  }
  const c = client;
  schemaReady ||= c.transaction(SCHEMA.map((s) => c.query(s))).catch((err: unknown) => {
    schemaReady = null;
    throw err;
  });
  await schemaReady;
  return c;
}

// The stored booking: the state plus the key of the request the team was
// last told about (so the same request is never sent twice).
export interface StoredBooking {
  state: BookingState | null;
  notifiedKey: string;
}

export async function loadSession(sessionId: string): Promise<{ turns: ChatTurn[]; booking: StoredBooking }> {
  const sql = await db();
  const rows = (await sql.query(`select turns, booking from ai_sessions where id = $1`, [sessionId])) as {
    turns: ChatTurn[];
    booking: { state?: BookingState; notifiedKey?: string } | null;
  }[];
  const b = rows[0]?.booking || null;
  return {
    turns: Array.isArray(rows[0]?.turns) ? rows[0].turns : [],
    booking: { state: b?.state || null, notifiedKey: String(b?.notifiedKey || "") },
  };
}

// Stores the session's recent turns (the caller passes history + new turns;
// only the last MAX_STORED_TURNS are kept). One chat is one visitor, so
// read-then-write is safe enough here.
export async function saveTurns(
  sessionId: string,
  turns: ChatTurn[],
  added: number,
  { channel = "web", locale = "", booking = null }: { channel?: string; locale?: string; booking?: StoredBooking | null } = {}
) {
  const sql = await db();
  await sql.query(
    `insert into ai_sessions (id, channel, turns, turn_count, locale, booking)
       values ($1, $2, $3::jsonb, $4, nullif($5, ''), $6::jsonb)
     on conflict (id) do update set
       turns = excluded.turns,
       turn_count = ai_sessions.turn_count + $4,
       locale = coalesce(excluded.locale, ai_sessions.locale),
       booking = coalesce(excluded.booking, ai_sessions.booking),
       updated_at = now()`,
    [sessionId, channel, JSON.stringify(turns.slice(-MAX_STORED_TURNS)), added, locale, booking ? JSON.stringify(booking) : null]
  );
}

// Phone numbers and e-mail addresses are not kept in the analytics log.
export function redact(text: string): string {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    // 9+ digits: a phone number; a date (8 digits) stays.
    .replace(/\+?\d[\d\s().-]{7,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "[phone]" : m));
}

export interface AiEvent {
  sessionId: string;
  channel?: string;
  provider: string | null;
  model: string | null;
  ok: boolean;
  fellBack: boolean;
  complexity: string;
  routeReason: string;
  intent: string | null;
  language: string | null;
  needsOperator: boolean | null;
  issues: string[];
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  attempts: unknown[];
  // The customer's question, for "most asked questions"; clipped.
  question: string;
}

export async function recordEvent(e: AiEvent) {
  const sql = await db();
  await sql.query(
    `insert into ai_events (session_id, channel, provider, model, ok, fell_back, complexity, route_reason, intent, language,
       needs_operator, issues, input_tokens, output_tokens, latency_ms, attempts, question)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17)`,
    [
      e.sessionId,
      e.channel || "web",
      e.provider,
      e.model,
      e.ok,
      e.fellBack,
      e.complexity,
      e.routeReason,
      e.intent,
      e.language,
      e.needsOperator,
      e.issues,
      e.inputTokens,
      e.outputTokens,
      e.latencyMs,
      JSON.stringify(e.attempts),
      redact(e.question).slice(0, 300),
    ]
  );
}
