// Ready tour requests: when the inbox assistant (inboxAi.js) sees that a
// customer has given everything needed to plan a trip (what, when, how many,
// where from), the request goes straight to the manager on WhatsApp, and the
// owner gets a copy in Telegram. The manager gets only the trip details in
// Georgian, never the customer's name, number or own words: the team stays
// the customer's contact.
//
// WhatsApp lets the business write freely only to a number that wrote in the
// last 24 hours; otherwise only an approved template may be sent. So the
// request goes as plain text when the manager wrote recently, else as the
// "tour_request" template (created from the admin panel, approved by Meta).
// If neither works, the Telegram copy says so and carries the whole request.
//
// Every request that reached the manager is remembered ("manager_requests"),
// so the manager's answer (a price, a confirmation, another offer, a
// question) can be passed back to that customer: see relayManagerReply() in
// inboxAi.js.

import { sendTelegram } from "./notifyBooking";
import { SITE_URL } from "../siteConfig";
import { getConfig, getConversation, markRequestForwarded, setConfig } from "./inboxStore";
import { georgianDate, otherWords } from "../ai/tripFacts.ts";
import { TRANSFER_LOCATIONS } from "../transfers/routeCalculator";
import { createTemplate, digits, getTemplate, sendTemplate, sendText } from "./whatsapp";

// "tour_request" (2026-10-26) carried a client field; this one has none.
export const TEMPLATE_NAME = "tour_request_details";
const TEMPLATE_LANGUAGE = "ka";
const TEMPLATE_BODY =
  "ახალი მოთხოვნა ტურზე Georgia Trips-იდან:\n\n{{1}}\n\nგთხოვთ, მოამზადოთ შეთავაზება და გამოგვიგზავნოთ ფასი.";
const TEMPLATE_EXAMPLE = [
  "თარიღი: 29 ოქტომბერი; ხალხი: 1; ადგილები: დაშბაშის კანიონი, ალგეთის ტბა; აყვანა: სასტუმრო თბილისში",
];
// One forward per chat a day: later messages of the same customer are the
// manager's to answer.
const FORWARD_AGAIN_AFTER_MS = 24 * 60 * 60 * 1000;
const WINDOW_MS = 24 * 60 * 60 * 1000;
// From this long after the manager's last message, they are asked to answer
// anything, so the next 24 hours stay open for plain-text forwards.
const PING_AFTER_MS = 22 * 60 * 60 * 1000;
const PING_TEXT =
  "🤖 გამარჯობა! მე ვარ Georgia Trips-ის ასისტენტი გიდო, ეს სატესტო შეტყობინებაა. გთხოვთ, უპასუხეთ ნებისმიერი სიტყვით (მაგ. „ok“), რომ AI-მ მომდევნო 24 საათი შეძლოს ტურების მოთხოვნების გამოგზავნა.";
// How the assistant opens every message to the manager.
const GREETING = "📨 გამარჯობა! მე ვარ Georgia Trips-ის ასისტენტი გიდო.";
// "requestSummary" of a customer who answered our offer (chatSoFar in inboxAi.js).
export const CUSTOMER_ANSWER = /კლიენტის პასუხი/;
const FINAL_WORD = "📅 თუ ჯავშანი საბოლოოდ დადასტურებულია, მომწერეთ „დადასტურებულია“ და ჯავშნებში ჩავწერ.";
const CHANNEL_LABELS = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram", email: "E-mail" };

const DEFAULTS = { enabled: true, phone: "995599186927", name: "Travel Georgia" };

// How long the manager has to answer a proposed price before the customer
// gets it anyway.
export const OFFER_WAIT_MS = 15 * 60 * 1000;
const OFFER_WAIT_MIN = OFFER_WAIT_MS / 60000;

// The price question to the manager, in Georgian. A price from the price list
// (offer.status set, see offerCheck.js) is already with the customer; with
// `known` they went on with their request after reading it, so nothing is left
// to offer: the manager only confirms.
export function offerManagerLines(offer) {
  const items = (offer.items || []).map((i) => `• ${i.label}: ${i.unitPrice} ₾${i.qty > 1 ? ` × ${i.qty}` : ""}`).join("\n");
  if (offer.known) {
    return (
      `💰 კლიენტმა ფასი უკვე იცის: ${offer.price || offer.total} ₾${items ? `\n${items}` : ""}\n\n` +
      `თუ თანახმა ხართ, მომწერეთ „დადასტურებულია“: კლიენტს ვეტყვი და ჯავშნებში ჩავწერ. თუ სხვა ფასი ან დრო გჭირდებათ, მომწერეთ.`
    );
  }
  if (offer.status) {
    return (
      `💰 კლიენტს შევთავაზეთ ფასი ჩვენი ფასების სიიდან: ${offer.total} ₾${items ? `\n${items}` : ""}\n\n` +
      `მისი პასუხი რომ მოვა, მოგწერთ. თუ ამ დროს ვერ ახერხებთ ან სხვა ფასი გჭირდებათ, მომწერეთ.`
    );
  }
  return (
    `💰 კლიენტს ვთავაზობ: ${offer.total} ₾${items ? `\n${items}` : ""}\n\n` +
    `თანახმა ხართ? უპასუხეთ „კი“, ან დაწერეთ სხვა ფასი, ან „არა“ და მიზეზი. ` +
    `თუ ${OFFER_WAIT_MIN} წუთში არ მიპასუხებთ, კლიენტს ამ ფასს გავუგზავნი.`
  );
}

// From the stored "ai" config: where ready requests go.
export function forwardSettingsFrom(ai) {
  const saved = ai?.forward || {};
  return { ...DEFAULTS, ...saved, phone: digits(saved.phone ?? DEFAULTS.phone) };
}

export async function getForwardSettings() {
  return forwardSettingsFrom(await getConfig("ai"));
}

export async function saveForwardSettings({ enabled, phone, name }) {
  const forward = { enabled: Boolean(enabled), phone: digits(phone), name: String(name || "").trim().slice(0, 60) };
  if (forward.enabled && forward.phone.length < 8) throw new Error("მიუთითეთ სწორი ნომერი ქვეყნის კოდით, მაგ. 995599186927.");
  await setConfig("ai", { forward });
  return forward;
}

// The manager's own chat is never answered by the assistant.
export async function isForwardTarget(channel, id) {
  if (channel !== "whatsapp") return false;
  return (await getForwardSettings()).phone === digits(id);
}

// Template status for the admin panel (null when not created yet).
export async function templateStatus() {
  const t = await getTemplate(TEMPLATE_NAME);
  return t ? { status: t.status, reason: t.rejected_reason || "" } : null;
}

export async function submitTemplate() {
  await createTemplate({ name: TEMPLATE_NAME, language: TEMPLATE_LANGUAGE, body: TEMPLATE_BODY, example: TEMPLATE_EXAMPLE });
  return templateStatus();
}

// What the AI wrote, minus anything that looks like contact details.
export const withoutContacts = (text) =>
  String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
    .replace(/\+?\d[\d\s()-]{6,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "" : m))
    .replace(/(?:https?:\/\/|www\.)\S+/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

const oneLine = (text, max) => {
  const flat = String(text || "").replace(/\s*\n+\s*/g, " · ").replace(/\s{2,}/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

// One message to the manager: as text while their 24-hour window is open, else
// in the approved template. { ok, how, messageId }.
export async function sendToManager(text) {
  const settings = await getForwardSettings();
  if (!settings.enabled || !settings.phone) return { ok: false, how: "მენეჯერთან გადაგზავნა გამორთულია" };
  try {
    const manager = await getConversation("whatsapp", settings.phone);
    const open = manager?.lastIncomingAt && Date.now() - manager.lastIncomingAt < WINDOW_MS;
    const sent = open
      ? await sendText({ to: settings.phone, text, source: "ai" })
      : await sendTemplate({ to: settings.phone, name: TEMPLATE_NAME, language: TEMPLATE_LANGUAGE, params: [oneLine(text, 1000)], text });
    return { ok: true, how: open ? "ტექსტით" : "შაბლონით", messageId: sent?.id || "" };
  } catch (err) {
    return { ok: false, how: err?.message || String(err) };
  }
}

// ── What changed since the request went to the manager ───────────────
// The model words the summary anew each time, so the texts cannot be compared
// (on 2026-12-27 the manager got the same request twice, the second time half in
// English). The facts are: date, time, people, route, car and the customer's
// answer to our offer.
const FACTS = { date: "თარიღი", time: "დრო", people: "ხალხი", vehicle: "მანქანა" };
const CARS_KA = { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი", sprinter: "სპრინტერი" };
const showFact = (key, value) => (key === "date" ? georgianDate(value) : key === "vehicle" ? CARS_KA[value] || value : String(value));
const YES = /თანახმა|აწყობს|ეთანხმ|დიახ|(?<!\p{L})კი(?!\p{L})|მოეწონა/u;
const NO = /უარ|არ აწყობს|არ არის თანახმა|არ სურს|ძვირ/u;
const answerIn = (summary) => (CUSTOMER_ANSWER.test(summary) ? String(summary).split(CUSTOMER_ANSWER).at(-1).replace(/^[\s:–-]+/, "") : "");
const mood = (answer) => (NO.test(answer) ? "no" : YES.test(answer) ? "yes" : answer);

// The changes in Georgian; [] when the customer only repeated themselves, null
// when it cannot be told (a request without its facts).
function changesSince(old, details, summary) {
  if (!old?.facts || !details) return null;
  const changes = Object.keys(FACTS)
    // A car the model has only now filled in is not the customer's change.
    .filter((k) => details[k] && String(details[k]) !== String(old.facts[k] || "") && (k !== "vehicle" || old.facts[k]))
    .map((k) => `${FACTS[k]}: ${showFact(k, details[k])}`);
  const answer = answerIn(summary);
  if (answer && mood(answer) !== mood(answerIn(old.summary))) changes.push(`კლიენტის პასუხი: ${answer}`);
  const more = withoutContacts(details.newDetails).trim();
  if (!changes.length && more && otherWords(details.customerWords) >= 3) changes.push(more);
  return changes;
}

const isGeorgian = (text) => {
  const letters = String(text || "").match(/\p{L}/gu) || [];
  return letters.filter((c) => /[\u10A0-\u10FF]/.test(c)).length >= letters.length * 0.6;
};
// "Batumi Airport" → its Georgian name; a place we do not know stays as written.
const bare = (name) => String(name || "").toLowerCase().replace(/\(.*?\)|international/g, "").replace(/\s+/g, " ").trim();
const placeKa = (name) => TRANSFER_LOCATIONS.find((l) => Object.values(l.names).some((n) => bare(n) === bare(name)))?.names.ka || name;
// The request line by line, in Georgian: from its facts when the model wrote it
// in another language.
function requestLines(summary, details) {
  const written = summary.split(/;\s*/).filter(Boolean);
  const inGeorgian = (l) => l.replace(/(?<!\d)20\d\d-\d\d-\d\d(?!\d)/g, georgianDate);
  const facts = details || {};
  const own = isGeorgian(summary)
    ? written.map(inGeorgian)
    : [
        facts.from && facts.to && `მარშრუტი: ${placeKa(facts.from)} → ${placeKa(facts.to)}`,
        ...Object.keys(FACTS).filter((k) => facts[k]).map((k) => `${FACTS[k]}: ${showFact(k, facts[k])}`),
        ...written.filter((l) => /\p{L}/u.test(l) && isGeorgian(l)).map(inGeorgian),
      ].filter(Boolean);
  if (facts.tour && !own.some((l) => l.includes(facts.tour))) own.unshift(`ჩვენი ტური: ${facts.tour}`);
  if (facts.kind === "transfer" && !own.some((l) => /დრო|საათ|რეის|\d:\d\d/.test(l))) own.push(`დრო: ${facts.time && facts.time !== "now" ? facts.time : facts.time ? "ახლავე" : "კლიენტმა ჯერ არ თქვა"}`);
  return own.join("\n");
}

// Sends one ready request on, once a day per chat; within that day only an
// update whose details changed (the customer added or corrected something)
// goes again, as the whole updated request. Returns how it went.
//
// With an `offer` (priceOffers.js: a total built from the site's own prices)
// the manager is asked to approve that price, change it or decline; without
// an answer in OFFER_WAIT_MS the customer gets it anyway (inboxAi.js
// sendDueOffers).
export async function forwardTourRequest({ channel, id, name, summary, customerText, language = "", offer = null, details: facts = null }) {
  const settings = await getForwardSettings();
  if (!settings.enabled || !settings.phone) return null;
  const details = withoutContacts(summary);
  if (!details) return null;
  const conversation = await getConversation(channel, id);
  const update = Boolean(conversation?.requestForwardedAt && Date.now() - conversation.requestForwardedAt < FORWARD_AGAIN_AFTER_MS);
  if (update && oneLine(details, 2000) === oneLine(conversation.requestSummary, 2000)) return null;
  const old = await findOpenRequest(channel, id).catch(() => null);
  const changes = update ? changesSince(old, facts, details) : null;
  // The same request in other words: the manager has it already. A new price is
  // news even then.
  if (changes && !changes.length && !(offer && offer.total !== (old.offer?.price || old.offer?.total))) return null;
  await markRequestForwarded(channel, id, details);

  const who = [name, CHANNEL_LABELS[channel], channel === "whatsapp" ? `+${id}` : ""].filter(Boolean).join(" · ");
  const lines = requestLines(details, facts);
  // The price already named for this request: the manager is not asked for one.
  const priced = !offer && update && old?.offer && !["rejected", "held"].includes(old.offer.status) ? old.offer : null;
  const ask = offer
    ? `\n\n${offerManagerLines(offer)}`
    : priced
      ? `\n\n💰 ფასი: ${priced.price || priced.total} ₾${priced.status === "waiting" ? " (თქვენს თანხმობას ელოდება)" : " (კლიენტმა უკვე იცის)"}.`
      : update
        ? "\n\nგთხოვთ, შეთავაზება ამის მიხედვით მოამზადოთ."
        : "\n\nგთხოვთ, მოამზადოთ შეთავაზება და გამოგვიგზავნოთ ფასი.";
  // The customer answered our offer: what is left is the manager's final word,
  // which puts the booking into the list (chatBookings.js).
  const final = update && CUSTOMER_ANSWER.test(details) ? `\n\n${FINAL_WORD}` : "";
  const text = update
    ? `${GREETING} გიგზავნით განახლებას წინა მოთხოვნაზე (იგივე კლიენტი), სრული მოთხოვნა:\n\n${changes?.length ? `🔄 შეიცვალა: ${changes.join("; ")}\n\n` : ""}${lines}${ask}${final}`
    : `${GREETING} გიგზავნით კლიენტის მოთხოვნას:\n\n${lines}${ask}`;

  let how;
  let sent;
  try {
    const manager = await getConversation("whatsapp", settings.phone);
    if (manager?.lastIncomingAt && Date.now() - manager.lastIncomingAt < WINDOW_MS) {
      sent = await sendText({ to: settings.phone, text, source: "ai" });
      how = "ტექსტით";
    } else {
      sent = await sendTemplate({
        to: settings.phone,
        name: TEMPLATE_NAME,
        language: TEMPLATE_LANGUAGE,
        // The approved template text is fixed, so the introduction rides in the parameter.
        params: [
          oneLine(`${GREETING} გიგზავნით ${update ? "განახლებას წინა მოთხოვნაზე" : "კლიენტის მოთხოვნას"} — ${lines}${offer ? ` — ${offerManagerLines(offer)}` : ""}${final}`, 1000),
        ],
        text,
      });
      how = "შაბლონით";
    }
  } catch (err) {
    how = `ვერ გაიგზავნა: ${err.message}`;
  }

  const ok = !how.startsWith("ვერ");
  if (ok) {
    const waiting = !offer
      ? null
      : offer.status
        ? { ...offer, price: offer.total, by: "price_list", sentAt: Date.now() }
        : { ...offer, status: "waiting", proposedAt: Date.now(), dueAt: Date.now() + OFFER_WAIT_MS };
    await rememberOpenRequest({ channel, id, name, summary: details, language, messageId: sent?.id || "", offer: waiting, facts }).catch(() => {});
  }
  await sendTelegram(
    `${ok ? "📨" : "⚠️"} ${update ? "მოთხოვნის განახლება" : "მზა მოთხოვნა"} ${ok ? "გადაეგზავნა" : "ვერ გადაეგზავნა"} ${settings.name || "მენეჯერს"}-ს (+${settings.phone}) — ${how}\n\n` +
      `${text}\n\nკლიენტი (მხოლოდ თქვენთვის): ${who}` +
        (customerText ? `\n\nკლიენტის შეტყობინება:\n${String(customerText).slice(0, 1500)}` : "") +
        `\n\nადმინი: ${SITE_URL}/admin`,
    "tour-request"
  );
  return { ok, how };
}

// ── Requests waiting for the manager's answer ────────────────────────
const OPEN_KEY = "manager_requests";
// A request older than this no longer takes the manager's answers.
const OPEN_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_OPEN = 20;

// The requests forwarded in the last week, newest first:
// [{ channel, id, name, summary, language, messageIds, at, answeredAt? }].
export async function listOpenRequests() {
  const items = (await getConfig(OPEN_KEY))?.items || [];
  return items.filter((r) => Date.now() - r.at < OPEN_FOR_MS).sort((a, b) => b.at - a.at);
}

async function saveOpenRequests(items) {
  await setConfig(OPEN_KEY, { items: items.slice(0, MAX_OPEN) }, { replace: true });
}

// A new request, or an update of the same customer's, joins the list. A new
// offer replaces the old one; an update without a price keeps the old one.
async function rememberOpenRequest({ channel, id, name, summary, language, messageId, offer = null, facts = null }) {
  const items = await listOpenRequests();
  const old = items.find((r) => r.channel === channel && r.id === id);
  const rest = items.filter((r) => r !== old);
  const messageIds = [messageId, ...(old?.messageIds || [])].filter(Boolean).slice(0, 10);
  const entry = { channel, id, name, summary, language: language || old?.language || "", messageIds, at: Date.now() };
  const known = facts && Object.fromEntries(["kind", "date", "time", "people", "from", "to", "vehicle", "tour"].map((k) => [k, facts[k] || old?.facts?.[k] || ""]));
  if (known || old?.facts) entry.facts = known || old.facts;
  // Confirmed by the manager, but a detail was missing (chatBookings.js).
  if (old?.bookingMissing) entry.bookingMissing = old.bookingMissing;
  const kept = offer || old?.offer || null;
  // The customer has been waiting since the first request: their further
  // messages do not start the wait again.
  if (kept?.status === "waiting" && old?.offer?.status === "waiting") kept.dueAt = Math.min(kept.dueAt, old.offer.dueAt);
  await saveOpenRequests([kept ? { ...entry, offer: kept } : entry, ...rest]);
}

export async function findOpenRequest(channel, id) {
  return (await listOpenRequests()).find((r) => r.channel === channel && r.id === id) || null;
}

// Changes the offer of one open request: { status, price, by, sentAt, ... }.
export async function updateOffer(channel, id, patch) {
  const items = await listOpenRequests();
  await saveOpenRequests(items.map((r) => (r.channel === channel && r.id === id && r.offer ? { ...r, offer: { ...r.offer, ...patch } } : r)));
}

// Changes one open request.
export async function updateRequest(channel, id, patch) {
  const items = await listOpenRequests();
  if (items.some((r) => r.channel === channel && r.id === id)) {
    await saveOpenRequests(items.map((r) => (r.channel === channel && r.id === id ? { ...r, ...patch } : r)));
  }
}

// Marks a request as answered by the manager (it stays open for follow-ups).
export async function markRequestAnswered(channel, id) {
  const items = await listOpenRequests();
  await saveOpenRequests(items.map((r) => (r.channel === channel && r.id === id ? { ...r, answeredAt: Date.now() } : r)));
}

// Keeps the manager's 24-hour window open: some 22 hours after their last
// message they get one short note asking for any answer. Runs after every
// webhook call and from /api/cron/manager-window; at most one note per
// message of theirs.
let pingCheckedAt = 0;
export async function keepManagerWindowOpen() {
  if (Date.now() - pingCheckedAt < 5 * 60 * 1000) return { checked: false };
  pingCheckedAt = Date.now();
  const settings = await getForwardSettings();
  if (!settings.enabled || !settings.phone) return { checked: true };
  const manager = await getConversation("whatsapp", settings.phone);
  const last = manager?.lastIncomingAt || 0;
  const since = Date.now() - last;
  if (!last || since < PING_AFTER_MS || since > WINDOW_MS - 60 * 1000) return { checked: true };
  const ping = (await getConfig("forward_ping")) || {};
  if (ping.forIncomingAt === last) return { checked: true };
  await setConfig("forward_ping", { forIncomingAt: last, sentAt: Date.now() });
  await sendText({ to: settings.phone, text: PING_TEXT, source: "ai" });
  return { checked: true, sent: true };
}
