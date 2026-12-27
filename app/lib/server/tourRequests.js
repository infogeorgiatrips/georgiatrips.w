// Ready requests: when the inbox assistant (inboxAi.js) sees that a customer
// has given everything needed to plan a trip, the request goes to the manager on
// WhatsApp, and the owner gets a copy in Telegram. The manager gets the trip and
// the name the customer uses in the chat app, never a phone number or e-mail.
//
// The owner's rules (2026-12-27, after one transfer reached the manager three
// times): one short message per order, with icons and without an introduction.
// - A price from our own list goes to the customer alone; the manager hears of
//   the order when the customer has answered it (rememberOffer).
// - WhatsApp's API cannot edit a sent message, so a change goes as one short
//   line in reply to the first message, never as the whole request again.
// - The owner's button in the admin panel ("ai".forward.enabled) switches all of
//   it off: then nothing goes to the manager and only the owner is told.
//
// WhatsApp lets the business write freely only to a number that wrote in the
// last 24 hours; otherwise only an approved template may be sent. So the
// request goes as plain text when the manager wrote recently, else as the
// template (created from the admin panel, approved by Meta). If neither works,
// the Telegram copy says so and carries the whole request.
//
// Every request is remembered ("manager_requests"), so the manager's answer (a
// price, a confirmation, another offer, a question) can be passed back to that
// customer: see relayManagerReply() in inboxAi.js.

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
const PING_TEXT = "🤖 Georgia Trips: გთხოვთ, მიპასუხოთ ერთი სიტყვით (მაგ. „ok“), რომ მოთხოვნები შემდეგი 24 საათიც მოგივიდეთ.";
// "requestSummary" of a customer who answered our offer (chatSoFar in inboxAi.js).
export const CUSTOMER_ANSWER = /კლიენტის პასუხი/;
const CHANNEL_LABELS = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram", email: "E-mail" };

const DEFAULTS = { enabled: true, phone: "995599186927", name: "Travel Georgia" };

// How long the manager has to answer a proposed price before the customer
// gets it anyway.
export const OFFER_WAIT_MS = 15 * 60 * 1000;
const OFFER_WAIT_MIN = OFFER_WAIT_MS / 60000;

// The price in the message to the manager, and what we need from them. A price
// the customer already knows only has to be confirmed.
const CONFIRM = "✅ მომწერეთ „დადასტურებულია“ ან სხვა ფასი.";
function priceLines(offer) {
  if (!offer) return "💰 რა ფასი შევთავაზო?";
  const items = offer.items?.length > 1 ? ` (${offer.items.map((i) => `${i.label} ${i.unitPrice}${i.qty > 1 ? ` × ${i.qty}` : ""}`).join(" + ")})` : "";
  if (offer.status && offer.status !== "waiting") return `💰 ${offer.price || offer.total} ₾${items} · კლიენტმა ფასი იცის\n${CONFIRM}`;
  return `💰 ${offer.total} ₾${items} · შევთავაზო?\n✅ „კი“, სხვა ფასი ან „არა“. ${OFFER_WAIT_MIN} წუთში თვითონ გავუგზავნი.`;
}

// From the stored "ai" config: where ready requests go.
export function forwardSettingsFrom(ai) {
  const saved = ai?.forward || {};
  return { ...DEFAULTS, ...saved, phone: digits(saved.phone ?? DEFAULTS.phone) };
}

export const isOn = (settings) => Boolean(settings.enabled && settings.phone);

export async function getForwardSettings() {
  return forwardSettingsFrom(await getConfig("ai"));
}

// The on/off button sends only `enabled`, the form only the number and the name.
export async function saveForwardSettings({ enabled, phone, name }) {
  const saved = await getForwardSettings();
  const forward = { enabled: enabled === undefined ? saved.enabled : Boolean(enabled), phone: phone === undefined ? saved.phone : digits(phone), name: name === undefined ? saved.name : String(name || "").trim().slice(0, 60) };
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
// in the approved template. { ok, how, messageId }; `off`: the owner has switched
// the manager off. `replyTo`: the message it is about.
export async function sendToManager(text, { replyTo } = {}) {
  const settings = await getForwardSettings();
  if (!isOn(settings)) return { ok: false, off: true, how: "მენეჯერი გამორთულია" };
  try {
    const manager = await getConversation("whatsapp", settings.phone);
    const open = manager?.lastIncomingAt && Date.now() - manager.lastIncomingAt < WINDOW_MS;
    const sent = open
      ? await sendText({ to: settings.phone, text, source: "ai", ...(replyTo ? { replyTo } : {}) })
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
const FACTS = ["date", "time", "people", "vehicle"];
const CARS_KA = { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი", sprinter: "სპრინტერი" };
const ICONS = { date: "📅", time: "🕒", people: "👥", vehicle: "🚗", pickup: "📍", luggage: "🧳", hotel: "🏨", days: "🗓️", answer: "💬" };
const showFact = (key, value) => (key === "date" ? georgianDate(value) : key === "vehicle" ? CARS_KA[value] || value : key === "time" && value === "now" ? "ახლავე" : String(value));
const fact = (key, value) => `${ICONS[key]} ${showFact(key, value)}`;
const YES = /თანახმა|აწყობს|ეთანხმ|დიახ|(?<!\p{L})კი(?!\p{L})|მოეწონა/u;
const NO = /უარ|არ აწყობს|არ არის თანახმა|არ სურს|ძვირ/u;
const answerIn = (summary) => (CUSTOMER_ANSWER.test(summary) ? String(summary).split(CUSTOMER_ANSWER).at(-1).replace(/^[\s:–-]+/, "") : "");
const mood = (answer) => (NO.test(answer) ? "no" : YES.test(answer) ? "yes" : answer);

/** "yes", "no", other words, or "" when the summary holds no answer of the customer. */
export const answerMood = (summary) => mood(answerIn(String(summary || "")));

// The changes in Georgian; [] when the customer only repeated themselves, null
// when it cannot be told (a request without its facts).
function changesSince(old, details, summary) {
  if (!old?.facts || !details) return null;
  const changes = FACTS
    // A car the model has only now filled in is not the customer's change.
    .filter((k) => details[k] && String(details[k]) !== String(old.facts[k] || "") && (k !== "vehicle" || old.facts[k]))
    .map((k) => fact(k, details[k]));
  const answer = answerIn(summary);
  if (answer && mood(answer) !== mood(answerIn(old.summary))) changes.push(fact("answer", answer));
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

// ── The message ──────────────────────────────────────────────────────
// What a line of the model's summary ("თარიღი: 28 დეკემბერი") is about.
const LABELS = [
  ["answer", CUSTOMER_ANSWER],
  ["time", /^(აყვანის დრო|დრო|საათ|რეის|ჩამოფრენ|ჩამოსვლის დრო)/u],
  ["date", /^(თარიღ|დღე$|როდის)/u],
  ["people", /^(ხალხ|მგზავრ|ადამიან|კაცი|რაოდენობ)/u],
  ["vehicle", /^(მანქან|ავტომობილ)/u],
  ["pickup", /^აყვან/u],
  ["luggage", /^(ბარგ|ჩემოდნ)/u],
  ["hotel", /^სასტუმრო/u],
  ["days", /^(დღეებ|ხანგრძლივ|დღეთა)/u],
  ["route", /^(მარშრუტ|ტრანსფერ|მიმართულ|ტური|ადგილ|ტურის)/u],
  // Said by the rest of the message.
  ["skip", /^(კლიენტ|ენა|ფასი|საკონტაქტო|სახელ|არხ|წყარო)/u],
];
const ARROW = /\s+(?:-|–|—|->|→)\s+/gu;

// The summary in parts: { date, time, …, other: ["ბიუჯეტი: 500 ₾"] }.
function partsOf(summary) {
  const parts = { other: [] };
  for (const line of String(summary || "").split(/;\s*|\n+/).map((l) => l.trim()).filter(Boolean)) {
    const text = line.replace(/(?<!\d)20\d\d-\d\d-\d\d(?!\d)/g, georgianDate);
    const [, label, value] = /^([^:]{2,40}):\s*(.+)$/u.exec(text) || [];
    const key = LABELS.find(([, re]) => re.test(label || text))?.[0];
    if (key === "skip" || (key === "route" && !value)) continue;
    if (key && value && !parts[key]) parts[key] = value;
    else parts.other.push(text);
  }
  return parts;
}

const shortTour = (title) => String(title || "").replace(/^[^:]{0,24}(?:დან|იდან):\s*/u, "").split(/\s+[—–|]\s+/)[0].trim();
// "თბილისი → გუდაური", "გოდერძის თოვლის ტური".
function titleOf(parts, facts) {
  if (facts.kind === "transfer") {
    const route = parts.route && isGeorgian(parts.route) ? parts.route.replace(ARROW, " → ") : "";
    return clipped(route || (facts.from && facts.to ? `${placeKa(facts.from)} → ${placeKa(facts.to)}` : ""), 90);
  }
  return clipped(shortTour(facts.tour) || (parts.route || "").replace(ARROW, " → "), 90);
}
const clipped = (text, max) => (text.length > max ? `${text.slice(0, max)}…` : text);
const KIND = { transfer: "ტრანსფერზე", tour: "ტურზე", package: "რამდენიმედღიან ტურზე" };

// The customer's name from the chat app; when it has none, a label made of the
// trip: "გოდერძის ტური 1".
function labelOf({ name, title, old, open }) {
  const own = withoutContacts(name).replace(/\s+/g, " ").trim();
  if (/\p{L}{2,}/u.test(own) && own !== "მომხმარებელი") return clipped(own, 40);
  if (old?.label) return old.label;
  const base = title || "მოთხოვნა";
  return `${base} ${open.filter((r) => r.label?.startsWith(base)).length + 1}`;
}

// The whole request, as short as it can be with every detail in it.
export function requestText({ summary, facts: given = {}, name = "", channel, offer = null, old = null, open = [] }) {
  const facts = given.kind || !/ტრანსფერ/.test(summary) ? given : { ...given, kind: "transfer" };
  const georgian = isGeorgian(summary);
  const parts = partsOf(georgian ? summary : summary.split(/;\s*/).filter(isGeorgian).join("; "));
  // The summary's own words when they say more than the fact ("3 ზრდასრული და 1 ბავშვი").
  const value = (key) => (facts[key] && !(key !== "date" && parts[key]?.includes(showFact(key, facts[key]))) ? fact(key, facts[key]) : parts[key] ? `${ICONS[key]} ${parts[key]}` : "");
  // "6 (4 ზრდასრული და 2 ბავშვი)"
  const heads = (parts.people?.match(/\d+/g) || []).map(Number);
  const people = heads.length > 1 && facts.people > 0 && heads.reduce((a, b) => a + b, 0) === Number(facts.people) ? `${fact("people", facts.people)} (${parts.people})` : value("people");
  const title = titleOf(parts, facts);
  const label = labelOf({ name, title, old, open });
  const time = value("time") || (facts.kind === "transfer" ? "🕒 დრო ჯერ არ უთქვამს" : "");
  const pickup = parts.pickup || (isGeorgian(facts.pickup) ? facts.pickup : "");
  const lines = [
    `${facts.kind === "transfer" ? "🚘" : "🏔️"} მოთხოვნა ${KIND[facts.kind] || "მოგზაურობაზე"}${title ? ` – ${title}` : ""}`,
    `👤 ${label} · ${CHANNEL_LABELS[channel] || channel}`,
    [value("date"), time].filter(Boolean).join(" · "),
    [people, value("luggage"), value("vehicle"), facts.days > 1 ? `🗓️ ${facts.days} დღე` : value("days")].filter(Boolean).join(" · "),
    pickup && !title.startsWith(pickup) && `📍 ${pickup}`,
    parts.hotel && `🏨 ${parts.hotel}`,
    ...parts.other.map((x) => `• ${x}`),
    parts.answer && `💬 ${parts.answer}`,
    priceLines(offer),
  ];
  return { text: lines.filter(Boolean).join("\n"), label, title };
}

// Does the manager have this request?
export const withManager = (request) => Boolean(request) && request.toManager !== false;

// A price from our own list has just gone to the customer: the manager gets the
// order once the customer has answered. The owner sees it at once.
export async function rememberOffer({ channel, id, name, summary, language = "", offer, details: facts = null, customerText = "" }) {
  const details = withoutContacts(summary);
  const open = await listOpenRequests();
  const old = open.find((r) => r.channel === channel && r.id === id) || null;
  const priced = { ...offer, price: offer.total, by: "price_list", sentAt: Date.now() };
  const { text, label } = requestText({ summary: details, facts: facts || {}, name, channel, offer: priced, old, open });
  await rememberOpenRequest({ channel, id, name, summary: details, language, messageId: "", offer: priced, facts, label, toManager: false });
  await sendTelegram(
    `💰 კლიენტს ფასი შევთავაზე და მის პასუხს ველოდები (მენეჯერთან ჯერ არ გამიგზავნია)\n\n${text.replace(`\n${CONFIRM}`, "")}${ownerLines({ channel, id, name, customerText })}`,
    "tour-request"
  );
}

const ownerLines = ({ channel, id, name, customerText }) =>
  `\n\nკლიენტი (მხოლოდ თქვენთვის): ${[name, CHANNEL_LABELS[channel], channel === "whatsapp" ? `+${id}` : ""].filter(Boolean).join(" · ")}` +
  (customerText ? `\n\nკლიენტის შეტყობინება:\n${String(customerText).slice(0, 1500)}` : "") +
  `\n\nადმინი: ${SITE_URL}/admin`;

// Sends one ready request on. The first time it is the whole request; after
// that only what has changed, as one short line in reply to it, and nothing at
// all when the customer only repeated themselves. Returns how it went, or null
// when there was nothing to send.
//
// With an `offer` (priceOffers.js: a total built from the site's own prices)
// the manager is asked to approve that price, change it or decline; without
// an answer in OFFER_WAIT_MS the customer gets it anyway (inboxAi.js
// sendDueOffers). `extra`: one more question, below the request.
export async function forwardTourRequest({ channel, id, name, summary, customerText, language = "", offer = null, details: given = null, extra = "" }) {
  const settings = await getForwardSettings();
  const on = isOn(settings);
  const details = withoutContacts(summary);
  if (!details && !given?.from && !given?.tour && !given?.date) return null;
  const [conversation, open] = await Promise.all([getConversation(channel, id), listOpenRequests().catch(() => [])]);
  const old = open.find((r) => r.channel === channel && r.id === id) || null;
  const known = Boolean(conversation?.requestForwardedAt && Date.now() - conversation.requestForwardedAt < FORWARD_AGAIN_AFTER_MS);
  // The manager has not seen it yet: the price was only offered, or they were off.
  const first = !known || (on && old?.toManager === false);
  const changes = known ? changesSince(old, given, details) : null;
  const newPrice = offer && offer.total !== (old?.offer?.price || old?.offer?.total) ? offer.total : 0;
  if (!first && !newPrice && (oneLine(details, 2000) === oneLine(conversation.requestSummary, 2000) || (changes && !changes.length))) return null;
  await markRequestForwarded(channel, id, details);

  // What an answer such as "yes" leaves out is known from before.
  const facts = given && { ...given };
  if (facts && old?.facts) for (const [k, v] of Object.entries(old.facts)) facts[k] ||= v;
  const priced = offer || (old?.offer && !["rejected", "held"].includes(old.offer.status) ? old.offer : null);
  const whole = requestText({ summary: details, facts: facts || {}, name, channel, offer: priced, old, open });
  const short = !first && (changes?.length || newPrice);
  const body = short
    ? [`✏️ ცვლილება – ${whole.label}${whole.title && !whole.label.startsWith(whole.title) ? ` · ${whole.title}` : ""}`, (changes || []).join(" · "), newPrice && priceLines(offer)].filter(Boolean).join("\n")
    : whole.text;

  const text = [body, extra].filter(Boolean).join("\n\n");
  const result = await sendToManager(text, { replyTo: short ? old?.messageIds?.at(-1) : undefined });
  if (result.ok || result.off) {
    const waiting = !offer
      ? null
      : offer.status
        ? { ...offer, price: offer.total, by: "price_list", sentAt: Date.now() }
        : { ...offer, status: "waiting", proposedAt: Date.now(), dueAt: Date.now() + OFFER_WAIT_MS };
    await rememberOpenRequest({ channel, id, name, summary: details || old?.summary || "", language, messageId: result.messageId || "", offer: waiting, facts, label: whole.label, toManager: result.ok || (!first && withManager(old)) }).catch(() => {});
  }
  const manager = `${settings.name || "მენეჯერს"} (+${settings.phone})`;
  const head = result.off
    ? `📝 ${short ? "ცვლილება მოთხოვნაში" : "ახალი მოთხოვნა"} (მენეჯერი გამორთულია, მხოლოდ თქვენ მოგივიდათ)`
    : `${result.ok ? "📨" : "⚠️"} ${short ? "ცვლილება" : "მოთხოვნა"} ${result.ok ? "გაეგზავნა" : "ვერ გაეგზავნა"}: ${manager} — ${result.how}`;
  await sendTelegram(`${head}\n\n${text}${ownerLines({ channel, id, name, customerText })}`, "tour-request");
  return result;
}

// ── Bookings made elsewhere (the site's form, GetYourGuide) ──────────
// The manager gets them in the same short form, only while switched on. They are
// no chats: an answer to one goes to the owner (inboxAi.js relayManagerReply).
export const BOOKING_HEAD = "🆕 ჯავშანი";
const SOURCES = { getyourguide: "GetYourGuide", website: "საიტიდან" };
export async function sendBookingToManager(booking) {
  if (!isOn(await getForwardSettings())) return false;
  const { customer = {}, trip = {}, pricing = {}, notes = {} } = booking;
  const transfer = booking.type === "transfer";
  const title = transfer ? `${oneLine(trip.pickup, 60)} → ${oneLine(trip.dropoff, 60)}` : clipped(shortTour(booking.tourTitle), 90);
  const source = SOURCES[booking.source?.source] || (booking.source?.source ? SOURCES.website : "");
  const text = [
    `${BOOKING_HEAD} ${transfer ? "ტრანსფერზე" : "ტურზე"} – ${title}`,
    `👤 ${withoutContacts(customer.fullName) || booking.bookingId}${source ? ` · ${source}` : ""}`,
    [trip.date && fact("date", trip.date), trip.time && fact("time", trip.time)].filter(Boolean).join(" · "),
    [trip.totalPeople && fact("people", trip.totalPeople), trip.vehicle && fact("vehicle", trip.vehicle)].filter(Boolean).join(" · "),
    !transfer && trip.pickup && `📍 ${oneLine(withoutContacts(trip.pickup), 120)}`,
    notes.customerNotes && `• ${oneLine(withoutContacts(notes.customerNotes), 200)}`,
    pricing.totalPrice > 0 && `💰 ${pricing.totalPrice} ${pricing.currency === "GEL" || !pricing.currency ? "₾" : pricing.currency}`,
    `№ ${booking.bookingId}${booking.status === "confirmed" ? " · დადასტურებულია" : ""}`,
  ].filter(Boolean).join("\n");
  const result = await sendToManager(text);
  if (!result.ok) console.error("[manager] booking not sent:", booking.bookingId, result.how);
  return result.ok;
}

// ── Requests waiting for the manager's answer ────────────────────────
const OPEN_KEY = "manager_requests";
// A request older than this no longer takes the manager's answers.
const OPEN_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_OPEN = 20;

// The requests forwarded in the last week, newest first:
// [{ channel, id, name, label, summary, language, messageIds, toManager, at,
// answeredAt? }]. `toManager` false: the manager has not got it (withManager).
export async function listOpenRequests() {
  const items = (await getConfig(OPEN_KEY))?.items || [];
  return items.filter((r) => Date.now() - r.at < OPEN_FOR_MS).sort((a, b) => b.at - a.at);
}

async function saveOpenRequests(items) {
  await setConfig(OPEN_KEY, { items: items.slice(0, MAX_OPEN) }, { replace: true });
}

// A new request, or an update of the same customer's, joins the list. A new
// offer replaces the old one; an update without a price keeps the old one.
async function rememberOpenRequest({ channel, id, name, summary, language, messageId, offer = null, facts = null, label = "", toManager = true }) {
  const items = await listOpenRequests();
  const old = items.find((r) => r.channel === channel && r.id === id);
  const rest = items.filter((r) => r !== old);
  const messageIds = [messageId, ...(old?.messageIds || [])].filter(Boolean).slice(0, 10);
  const entry = { channel, id, name, summary, language: language || old?.language || "", messageIds, label, toManager, at: Date.now() };
  const known = facts && Object.fromEntries(["kind", "date", "time", "people", "from", "to", "vehicle", "tour", "pickup"].map((k) => [k, facts[k] || old?.facts?.[k] || ""]));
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
