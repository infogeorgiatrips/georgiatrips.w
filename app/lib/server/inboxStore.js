// Admin inbox storage (WhatsApp, Messenger, Instagram and customers' e-mails) in Neon Postgres.
//
// Chats used to live in Firestore, whose free plan allows 50k reads a day;
// an admin panel that polls its inbox spent that in an evening and locked
// the whole site out. Postgres has no per-read quota, so the inbox lives here
// and Firestore keeps only the site's own data.
//
// Vercel → Storage → Neon adds DATABASE_URL to the project. Tables are
// created on first use (see SCHEMA), so a fresh database needs no setup.

import { createHash } from "node:crypto";
import { neon } from "@neondatabase/serverless";

// "email": customers' e-mails from Gmail (mailReader.js), one chat per sender
// address, answered in the Gmail thread they last wrote in (gmailApi.js).
export const CHANNELS = new Set(["whatsapp", "messenger", "instagram", "email"]);

export class InboxError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

const SCHEMA = [
  `create table if not exists inbox_conversations (
    channel text not null,
    id text not null,
    profile_name text,
    last_message_at bigint,
    last_text text,
    last_direction text,
    last_incoming_at bigint,
    unread integer not null default 0,
    updated_at timestamptz not null default now(),
    primary key (channel, id)
  )`,
  `create index if not exists inbox_conversations_recent on inbox_conversations (channel, last_message_at desc)`,
  `create table if not exists inbox_messages (
    channel text not null,
    conversation_id text not null,
    id text not null,
    direction text not null,
    source text,
    type text,
    text text,
    timestamp bigint not null,
    media_id text,
    reply_to text,
    status text,
    error text,
    created_at timestamptz not null default now(),
    primary key (channel, id)
  )`,
  `create index if not exists inbox_messages_thread on inbox_messages (channel, conversation_id, timestamp)`,
  // Messenger photos and stickers come with a public CDN link.
  `alter table inbox_messages add column if not exists media_url text`,
  // The inbox assistant (inboxAi.js): switched off for one chat, its
  // suggested reply, and the customer message it last answered.
  `alter table inbox_conversations add column if not exists ai_off boolean not null default false`,
  `alter table inbox_conversations add column if not exists ai_draft text`,
  `alter table inbox_conversations add column if not exists ai_draft_at bigint`,
  `alter table inbox_conversations add column if not exists ai_handled_at bigint`,
  // When the assistant last forwarded this chat as a ready tour request.
  `alter table inbox_conversations add column if not exists request_forwarded_at bigint`,
  `alter table inbox_conversations add column if not exists request_summary text`,
  // Pilot mode: a ready request the assistant prepared, waiting for the
  // admin to forward it to the manager ({ summary, language, customerText, at }).
  `alter table inbox_conversations add column if not exists request_draft jsonb`,
  // E-mail chats: the Gmail thread to answer in ({ threadId, messageId,
  // references, subject }), from the customer's latest e-mail.
  `alter table inbox_conversations add column if not exists email_meta jsonb`,
  // When the assistant last sent a gentle follow-up in this chat (inboxAi.js
  // sendFollowUps): at most one per message of ours.
  `alter table inbox_conversations add column if not exists ai_nudged_at bigint`,
  // When the assistant was switched on in this chat by hand: what the team
  // wrote before that no longer pauses it (inboxAi.js teamActive).
  `alter table inbox_conversations add column if not exists ai_resumed_at bigint`,
  // Which model wrote the assistant's message, and its waiting draft
  // (inboxAi.js authorOf). For the team only.
  `alter table inbox_messages add column if not exists ai_model text`,
  `alter table inbox_conversations add column if not exists ai_draft_model text`,
  `create table if not exists inbox_contacts (
    phone text primary key,
    name text not null default '',
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists inbox_config (
    key text primary key,
    value jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
  )`,
  // E-mails read from Gmail with the assistant's Georgian summary
  // (mailReader.js). importance: 3 high, 2 medium, 1 low.
  `create table if not exists mail_digest (
    id text primary key,
    thread_id text,
    received_at bigint not null,
    from_name text,
    from_email text,
    subject text,
    importance integer not null default 1,
    data jsonb not null default '{}'::jsonb,
    done boolean not null default false,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists mail_digest_recent on mail_digest (received_at desc)`,
  // Bookings Firestore could not take, until they are moved there
  // (bookingBackup.js). Normally empty.
  `create table if not exists booking_backup (
    id text primary key,
    data jsonb not null,
    created_at timestamptz not null default now()
  )`,
];

// Which SCHEMA the database has, kept in inbox_config "schema". "alter table"
// locks the whole table even when there is nothing to add, so running SCHEMA on
// every cold instance made instances that start together (a chat with many
// photos) deadlock and answer 500. Now it runs only when SCHEMA has changed,
// one instance at a time.
const SCHEMA_VERSION = createHash("sha256").update(SCHEMA.join(";")).digest("hex").slice(0, 16);
const SCHEMA_LOCK = 726354;

async function ensureSchema(sql) {
  const rows = await sql.query(`select value->>'version' as version from inbox_config where key = 'schema'`).catch((err) => {
    if (err?.code === "42P01") return []; // a new database: no tables yet
    throw err;
  });
  if (rows[0]?.version === SCHEMA_VERSION) return;
  await sql.transaction([
    sql.query(`select pg_advisory_xact_lock(${SCHEMA_LOCK})`),
    ...SCHEMA.map((statement) => sql.query(statement)),
    sql.query(
      `insert into inbox_config (key, value) values ('schema', jsonb_build_object('version', $1::text))
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [SCHEMA_VERSION]
    ),
  ]);
}

let client = null;
let schemaReady = null;

async function db() {
  if (!client) {
    if (!process.env.DATABASE_URL) {
      throw new InboxError("DATABASE_URL არ არის მითითებული Vercel-ში (Storage → Neon).", 503);
    }
    client = neon(process.env.DATABASE_URL);
  }
  // Each cold function instance pays for this one small query before its
  // first real one.
  schemaReady ||= ensureSchema(client).catch((err) => {
    schemaReady = null;
    throw err;
  });
  await schemaReady;
  return client;
}

const query = async (text, params = []) => (await db()).query(text, params);

// ── Messages ─────────────────────────────────────────────────────────

// Stores messages once each (Meta retries deliveries, so the same message can
// arrive twice) and keeps each conversation's summary up to date. Items are
// { conversationId, profileName?, record }; returns the ones that were new.
// `live` marks real-time customer messages, the only ones that count as unread.
// `summary: false` leaves the conversation as it is (our own reactions).
export async function saveMessages(channel, items, { live = false, summary = true } = {}) {
  const valid = items.filter((item) => item.conversationId && item.record?.id);
  if (!valid.length) return [];

  const fresh = [];
  for (let i = 0; i < valid.length; i += 50) {
    const part = valid.slice(i, i + 50);
    const inserted = await Promise.all(
      part.map(({ conversationId, record: r }) =>
        query(
          `insert into inbox_messages
             (channel, conversation_id, id, direction, source, type, text, timestamp, media_id, reply_to, status, error, media_url)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           on conflict (channel, id) do nothing
           returning id`,
          [
            channel,
            conversationId,
            r.id,
            r.direction,
            r.source ?? null,
            r.type ?? null,
            r.text ?? "",
            r.timestamp,
            r.mediaId ?? null,
            r.replyTo ?? null,
            r.status ?? null,
            r.error ?? null,
            r.mediaUrl ?? null,
          ]
        )
      )
    );
    part.forEach((item, j) => inserted[j].length && fresh.push(item));
  }

  if (!summary) return fresh;

  const byConversation = new Map();
  for (const item of fresh) {
    const entry = byConversation.get(item.conversationId) || { latest: null, lastIncomingAt: null, incoming: 0, profileName: null };
    if (!entry.latest || item.record.timestamp >= entry.latest.timestamp) entry.latest = item.record;
    if (item.record.direction === "in") {
      entry.lastIncomingAt = Math.max(entry.lastIncomingAt || 0, item.record.timestamp);
      if (live) entry.incoming += 1;
    }
    entry.profileName = item.profileName || entry.profileName;
    byConversation.set(item.conversationId, entry);
  }

  // The summary only moves forward: old history arriving late never
  // replaces a newer last message.
  await Promise.all(
    [...byConversation].map(([id, e]) =>
      query(
        `insert into inbox_conversations
           (channel, id, profile_name, last_message_at, last_text, last_direction, last_incoming_at, unread)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (channel, id) do update set
           profile_name = coalesce(excluded.profile_name, inbox_conversations.profile_name),
           last_text = case when inbox_conversations.last_message_at is null
             or excluded.last_message_at >= inbox_conversations.last_message_at
             then excluded.last_text else inbox_conversations.last_text end,
           last_direction = case when inbox_conversations.last_message_at is null
             or excluded.last_message_at >= inbox_conversations.last_message_at
             then excluded.last_direction else inbox_conversations.last_direction end,
           last_message_at = greatest(inbox_conversations.last_message_at, excluded.last_message_at),
           last_incoming_at = greatest(inbox_conversations.last_incoming_at, excluded.last_incoming_at),
           unread = inbox_conversations.unread + excluded.unread,
           updated_at = now()`,
        [channel, id, e.profileName, e.latest.timestamp, e.latest.text, e.latest.direction, e.lastIncomingAt, e.incoming]
      )
    )
  );
  return fresh;
}

// Delivery/read receipt for a message sent from the site. A receipt for a
// message this site never stored (sent from the phone) changes nothing.
export async function updateMessageStatus(channel, id, status, error) {
  await query(`update inbox_messages set status = $3, error = $4 where channel = $1 and id = $2`, [
    channel,
    id,
    status ?? null,
    error ?? null,
  ]);
}

const toConversation = (row) => ({
  channel: row.channel,
  id: row.id,
  profileName: row.profile_name || "",
  lastMessageAt: Number(row.last_message_at) || 0,
  lastText: row.last_text || "",
  lastDirection: row.last_direction || "",
  lastIncomingAt: Number(row.last_incoming_at) || 0,
  unread: row.unread || 0,
  aiOff: Boolean(row.ai_off),
  aiResumedAt: Number(row.ai_resumed_at) || 0,
  aiDraft: row.ai_draft || "",
  aiDraftModel: row.ai_draft_model || "",
  aiDraftAt: Number(row.ai_draft_at) || 0,
  aiHandledAt: Number(row.ai_handled_at) || 0,
  requestForwardedAt: Number(row.request_forwarded_at) || 0,
  requestSummary: row.request_summary || "",
  requestDraft: row.request_draft || null,
  emailMeta: row.email_meta || null,
});

// Latest chats of one channel, or of all channels when `channel` is empty.
export async function listConversations(channel, limit = 300) {
  const rows = channel
    ? await query(
        `select * from inbox_conversations where channel = $1 order by last_message_at desc nulls last limit $2`,
        [channel, limit]
      )
    : await query(`select * from inbox_conversations order by last_message_at desc nulls last limit $1`, [limit]);
  return rows.map(toConversation);
}

export async function getConversation(channel, id) {
  const rows = await query(`select * from inbox_conversations where channel = $1 and id = $2`, [channel, id]);
  return rows[0] ? toConversation(rows[0]) : null;
}

// The latest `limit` messages of one chat, oldest first.
export async function listMessages(channel, conversationId, limit = 300) {
  const rows = await query(
    `select * from (
       select * from inbox_messages where channel = $1 and conversation_id = $2
       order by timestamp desc limit $3
     ) latest order by timestamp asc`,
    [channel, conversationId, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    direction: r.direction,
    source: r.source || "",
    type: r.type || "",
    text: r.text || "",
    timestamp: Number(r.timestamp) || 0,
    mediaId: r.media_id || "",
    mediaUrl: r.media_url || "",
    replyTo: r.reply_to || "",
    status: r.status || "",
    error: r.error || "",
    aiModel: r.ai_model || "",
  }));
}

// Writes a conversation summary as is (the one-time import from Firestore).
export async function putConversation(channel, c) {
  await query(
    `insert into inbox_conversations
       (channel, id, profile_name, last_message_at, last_text, last_direction, last_incoming_at, unread)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (channel, id) do update set
       profile_name = coalesce(excluded.profile_name, inbox_conversations.profile_name),
       last_message_at = greatest(inbox_conversations.last_message_at, excluded.last_message_at),
       last_incoming_at = greatest(inbox_conversations.last_incoming_at, excluded.last_incoming_at),
       unread = greatest(inbox_conversations.unread, excluded.unread),
       updated_at = now()`,
    [
      channel,
      c.id,
      c.profileName || null,
      c.lastMessageAt || null,
      c.lastText || "",
      c.lastDirection || null,
      c.lastIncomingAt || null,
      c.unread || 0,
    ]
  );
}

export async function setEmailMeta(id, meta) {
  await query(`update inbox_conversations set email_meta = $2::jsonb where channel = 'email' and id = $1`, [id, JSON.stringify(meta)]);
}

export async function markRead(channel, id) {
  await query(`update inbox_conversations set unread = 0 where channel = $1 and id = $2 and unread > 0`, [channel, id]);
}

// ── Inbox assistant ──────────────────────────────────────────────────

// Claims the reply to the customer message sent at `at`: true for exactly
// one caller, so two webhook deliveries never answer the same message twice.
export async function claimAiTurn(channel, id, at) {
  const rows = await query(
    `update inbox_conversations set ai_handled_at = $3
     where channel = $1 and id = $2 and (ai_handled_at is null or ai_handled_at < $3)
     returning id`,
    [channel, id, at]
  );
  return rows.length > 0;
}

// Chats where our side wrote last, between two moments, with no follow-up
// sent after that message yet (inboxAi.js sendFollowUps).
export async function listAwaitingCustomer(from, to, limit = 25) {
  const rows = await query(
    `select * from inbox_conversations
     where last_direction = 'out' and channel <> 'email' and not ai_off
       and last_message_at >= $1 and last_message_at <= $2
       and (ai_nudged_at is null or ai_nudged_at < last_message_at)
     order by last_message_at desc limit $3`,
    [from, to, limit]
  );
  return rows.map(toConversation);
}

// True for one caller: marks that the follow-up for our message at `at` is sent.
export async function claimFollowUp(channel, id, at) {
  const rows = await query(
    `update inbox_conversations set ai_nudged_at = $4
     where channel = $1 and id = $2 and last_message_at = $3 and (ai_nudged_at is null or ai_nudged_at < $3)
     returning id`,
    [channel, id, at, Date.now()]
  );
  return rows.length > 0;
}

export async function setAiDraft(channel, id, text, model = "") {
  await query(`update inbox_conversations set ai_draft = $3, ai_draft_at = $4, ai_draft_model = $5 where channel = $1 and id = $2`, [
    channel,
    id,
    text || null,
    text ? Date.now() : null,
    (text && model) || null,
  ]);
}

// Who wrote a message the assistant sent. A write of its own, after the
// message is stored: Meta's echo of a Messenger message may store it first.
export async function noteAiModel(channel, messageId, model) {
  await query(`update inbox_messages set ai_model = $3 where channel = $1 and id = $2`, [channel, messageId, model]);
}

// The same for a draft the admin has sent unchanged.
export async function noteDraftModel(channel, messageId) {
  await query(
    `update inbox_messages m set ai_model = c.ai_draft_model
     from inbox_conversations c
     where m.channel = $1 and m.id = $2 and c.channel = m.channel and c.id = m.conversation_id`,
    [channel, messageId]
  );
}

// When a ready tour request went to the manager, and what it said.
export async function markRequestForwarded(channel, id, summary = "") {
  await query(
    `update inbox_conversations set request_forwarded_at = $3, request_summary = $4 where channel = $1 and id = $2`,
    [channel, id, Date.now(), summary]
  );
}

// A ready request waiting for the admin's "forward" button (null clears it).
export async function setRequestDraft(channel, id, draft) {
  await query(`update inbox_conversations set request_draft = $3::jsonb where channel = $1 and id = $2`, [
    channel,
    id,
    draft ? JSON.stringify(draft) : null,
  ]);
}

// Off: until it is switched on again. On: at once, also when the assistant was
// only pausing because the team had written.
export async function setAiOff(channel, id, off) {
  await query(
    `update inbox_conversations
     set ai_off = $3::boolean, ai_resumed_at = case when $3::boolean then ai_resumed_at else $4::bigint end
     where channel = $1 and id = $2`,
    [channel, id, Boolean(off), Date.now()]
  );
}

// The team's own replies (not the assistant's) with the customer messages
// they answered: up to 3 customer messages from the day before each reply.
// The assistant learns the team's answers from these (inboxAi.js).
export async function listTeamReplies(limit = 400) {
  const rows = await query(
    `select o.channel, o.conversation_id, o.text as reply, o.timestamp,
       (select string_agg(q.text, E'\\n' order by q.timestamp)
          from (select i.text, i.timestamp from inbox_messages i
                where i.channel = o.channel and i.conversation_id = o.conversation_id
                  and i.direction = 'in' and i.timestamp < o.timestamp and i.timestamp > o.timestamp - 86400000
                order by i.timestamp desc limit 3) q) as question
     from inbox_messages o
     where o.direction = 'out' and coalesce(o.source, '') <> 'ai' and coalesce(o.text, '') <> ''
       and coalesce(o.type, '') <> 'reaction'
     order by o.timestamp desc
     limit $1`,
    [limit]
  );
  return rows
    .filter((r) => r.question)
    .map((r) => ({
      channel: r.channel,
      conversationId: r.conversation_id,
      question: r.question,
      reply: r.reply,
      timestamp: Number(r.timestamp) || 0,
    }));
}

// ── The assistant's reading queue (inboxAi.js learnPending) ──────────
// Every reply the team wrote itself is read once, oldest first; "ai".learnedUpTo
// is the timestamp of the last one read.

const TEAM_TEXT = `direction = 'out' and coalesce(source, '') <> 'ai' and coalesce(text, '') <> '' and coalesce(type, '') <> 'reaction'`;

export async function listTeamMessagesAfter(after, limit = 15) {
  const rows = await query(
    `select channel, conversation_id, timestamp, text from inbox_messages
     where ${TEAM_TEXT} and timestamp > $1 order by timestamp asc limit $2`,
    [after, limit]
  );
  return rows.map((r) => ({ channel: r.channel, conversationId: r.conversation_id, timestamp: Number(r.timestamp) || 0, text: r.text || "" }));
}

export async function countTeamMessagesAfter(after) {
  const rows = await query(`select count(*)::int as n from inbox_messages where ${TEAM_TEXT} and timestamp > $1`, [after]);
  return rows[0]?.n || 0;
}

// Timestamp of the team's n-th newest reply (0 when there are fewer).
export async function teamMessageTimeFromEnd(n) {
  const rows = await query(
    `select timestamp from inbox_messages where ${TEAM_TEXT} order by timestamp desc offset $1 limit 1`,
    [Math.max(0, n - 1)]
  );
  return Number(rows[0]?.timestamp) || 0;
}

// The latest `limit` messages of one chat sent between two moments, oldest first.
export async function listMessagesBetween(channel, conversationId, from, to, limit = 12) {
  const rows = await query(
    `select direction, source, text, timestamp from (
       select * from inbox_messages
       where channel = $1 and conversation_id = $2 and timestamp >= $3 and timestamp <= $4
       order by timestamp desc limit $5
     ) latest order by timestamp asc`,
    [channel, conversationId, from, to, limit]
  );
  return rows.map((r) => ({ direction: r.direction, source: r.source || "", text: r.text || "", timestamp: Number(r.timestamp) || 0 }));
}

// True for one caller at a time: a lock that frees itself after `ms`.
export async function claimLock(key, ms) {
  const now = Date.now();
  const rows = await query(
    `insert into inbox_config (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()
     where coalesce((inbox_config.value->>'at')::bigint, 0) < $3
     returning key`,
    [key, JSON.stringify({ at: now }), now - ms]
  );
  return rows.length > 0;
}

export async function releaseLock(key) {
  await query(`update inbox_config set value = '{"at":0}'::jsonb where key = $1`, [key]);
}

// Number of chats with unread messages, per channel (admin menu badges).
export async function unreadCounts() {
  const rows = await query(`select channel, count(*)::int as n from inbox_conversations where unread > 0 group by channel`);
  const counts = { whatsapp: 0, messenger: 0, instagram: 0, email: 0 };
  for (const r of rows) counts[r.channel] = r.n;
  return counts;
}

// ── WhatsApp contacts (names saved on the business phone) ────────────

export async function saveContacts(changes) {
  for (const { phone, name, remove } of changes) {
    if (remove) await query(`delete from inbox_contacts where phone = $1`, [phone]);
    else
      await query(
        `insert into inbox_contacts (phone, name) values ($1, $2)
         on conflict (phone) do update set name = excluded.name, updated_at = now()`,
        [phone, name || ""]
      );
  }
}

export async function listContacts() {
  const rows = await query(`select phone, name from inbox_contacts`);
  return Object.fromEntries(rows.map((r) => [r.phone, r.name]));
}

// ── E-mail digest (mailReader.js) ────────────────────────────────────

// Which of these Gmail message ids are already summarized.
export async function knownMailIds(ids) {
  if (!ids.length) return new Set();
  const rows = await query(`select id from mail_digest where id = any($1::text[])`, [ids]);
  return new Set(rows.map((r) => r.id));
}

export async function saveMailDigest(m) {
  await query(
    `insert into mail_digest (id, thread_id, received_at, from_name, from_email, subject, importance, data)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     on conflict (id) do nothing`,
    [m.id, m.threadId || "", m.receivedAt, m.fromName || "", m.fromEmail || "", m.subject || "", m.importance, JSON.stringify(m.data || {})]
  );
}

// Unhandled first, then the most important, then the newest.
export async function listMailDigests({ sinceMs = 0, limit = 150 } = {}) {
  const rows = await query(
    `select * from mail_digest where received_at >= $1
       and coalesce((data->>'hidden')::boolean, false) = false
     order by done asc, importance desc, received_at desc limit $2`,
    [sinceMs, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    threadId: r.thread_id || "",
    receivedAt: Number(r.received_at) || 0,
    fromName: r.from_name || "",
    fromEmail: r.from_email || "",
    subject: r.subject || "",
    importance: r.importance,
    done: r.done,
    ...r.data,
  }));
}

// Every stored mail summary removed: the list starts empty (owner's choice).
export async function clearMailDigests() {
  const rows = await query(`delete from mail_digest returning id`);
  return rows.length;
}

export async function setMailDone(id, done) {
  await query(`update mail_digest set done = $2 where id = $1`, [id, Boolean(done)]);
}

// ── Bookings waiting for Firestore (bookingBackup.js) ────────────────

export async function putBookingBackup(id, data) {
  await query(`insert into booking_backup (id, data) values ($1, $2::jsonb) on conflict (id) do nothing`, [id, JSON.stringify(data)]);
}

export async function getBookingBackup(id) {
  const rows = await query(`select data from booking_backup where id = $1`, [id]);
  return rows[0]?.data || null;
}

export async function listBookingBackups(limit = 50) {
  return query(`select id, data from booking_backup order by created_at limit $1`, [limit]);
}

export async function deleteBookingBackup(id) {
  await query(`delete from booking_backup where id = $1`, [id]);
}

// ── Config (access tokens; never sent to the browser) ────────────────

export async function getConfig(key) {
  const rows = await query(`select value from inbox_config where key = $1`, [key]);
  return rows[0]?.value || null;
}

// Sets value[field][id] = entry without touching the other entries (two
// people may save different answers of one form at the same time).
export async function setConfigEntry(key, field, id, entry) {
  await query(
    `insert into inbox_config (key, value) values ($1, jsonb_build_object($2::text, jsonb_build_object($3::text, $4::jsonb)))
     on conflict (key) do update set
       value = inbox_config.value || jsonb_build_object($2::text, coalesce(inbox_config.value -> $2::text, '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb)),
       updated_at = now()`,
    [key, field, id, JSON.stringify(entry)]
  );
}

// Merges `patch` into the stored value (`replace` overwrites it instead).
export async function setConfig(key, patch, { replace = false } = {}) {
  await query(
    `insert into inbox_config (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set
       value = case when $3 then excluded.value else inbox_config.value || excluded.value end,
       updated_at = now()`,
    [key, JSON.stringify(patch), replace]
  );
}
