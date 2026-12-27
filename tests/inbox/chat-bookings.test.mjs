// The manager's final "confirmed" puts the customer's trip into the bookings,
// once, with only what was really said. The model, the database, Firestore and
// Meta are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

process.env.AGENT_PILOT = "0";
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const MANAGER = "995599000000";
const CUSTOMER = "447700900000";
const NEXT_YEAR = new Date().getFullYear() + 1;
const DATE = `${NEXT_YEAR}-02-07`;

let config, chats, handled, toManager, toCustomer, telegram, answers, calls, docs, pushed, firestoreDown;
beforeEach(() => {
  const now = Date.now();
  config = {
    ai: { mode: "auto", forward: { enabled: true, phone: MANAGER, name: "M" } },
    manager_requests: {
      items: [{
        channel: "whatsapp", id: CUSTOMER, name: "Ann", language: "English", messageIds: ["req1"], at: now - 60000,
        summary: "მარშრუტი: თბილისის აეროპორტი - გუდაური; ხალხი: 12; კლიენტის პასუხი: თანახმაა",
        offer: { total: 700, price: 700, status: "sent", by: "price_list", items: [], text: "" },
      }],
    },
  };
  chats = {
    [CUSTOMER]: [
      { id: "c1", direction: "in", type: "text", text: "Minibus for 12 from Tbilisi Airport to Gudauri Lodge on 7 February, landing 14:30", timestamp: now - 90000 },
      { id: "c2", direction: "out", source: "ai", type: "text", text: "The price is 700 ₾. Does that suit you?", timestamp: now - 80000 },
      { id: "c3", direction: "in", type: "text", text: "Yes, great", timestamp: now - 70000 },
    ],
    [MANAGER]: [{ id: "req1", direction: "out", source: "ai", type: "text", text: "განახლება: კლიენტი თანახმაა", timestamp: now - 60000 }],
  };
  handled = {};
  [toManager, toCustomer, telegram, calls, pushed] = [[], [], [], [], []];
  docs = {};
  firestoreDown = false;
});

mock.module(at("server/inboxStore.js"), {
  exports: {
    claimAiTurn: async (_c, id, t) => ((handled[id] || 0) >= t ? false : ((handled[id] = t), true)),
    claimFollowUp: async () => false,
    claimLock: async () => true,
    releaseLock: async () => {},
    listAwaitingCustomer: async () => [],
    listContacts: async () => ({}),
    listConversations: async () => [{ channel: "whatsapp", id: CUSTOMER, profileName: "Ann" }],
    countTeamMessagesAfter: async () => 0,
    getConfig: async (k) => config[k] || null,
    setConfig: async (k, v, { replace } = {}) => void (config[k] = replace ? v : { ...config[k], ...v }),
    setConfigEntry: async (k, f, id, v) => void (config[k] = { ...config[k], [f]: { ...config[k]?.[f], [id]: v } }),
    getConversation: async (channel, id) => ({ channel, id, profileName: id === CUSTOMER ? "Ann" : "M", aiHandledAt: handled[id] || 0, lastIncomingAt: Date.now() }),
    listMessages: async (_c, id, n) => (chats[id] || []).slice(-n),
    listMessagesBetween: async () => [],
    listTeamMessagesAfter: async () => [],
    listTeamReplies: async () => [],
    markRequestForwarded: async () => {},
    noteAiModel: async () => {}, setAiDraft: async () => {},
    setRequestDraft: async () => {},
    teamMessageTimeFromEnd: async () => 0,
  },
});
mock.module(at("server/whatsapp.js"), {
  exports: {
    digits: (s) => String(s || "").replace(/\D/g, ""),
    createTemplate: async () => {}, getTemplate: async () => null, downloadMedia: async () => null,
    sendPhoto: async () => ({}), sendTemplate: async () => ({ id: "t" }),
    sendText: async ({ to, text }) => ((to === MANAGER ? toManager : toCustomer).push(text), { id: "x" }),
  },
});
mock.module(at("server/messenger.js"), { exports: { sendText: async () => {}, sendPhoto: async () => {} } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async (t) => void telegram.push(t) } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "" } });
mock.module(at("server/siteBrief.js"), { exports: { buildSiteBrief: async () => "" } });
mock.module(at("server/cachedData.js"), { exports: { getCachedTours: async () => [{ id: "gonio", title: { ka: "გონიოს ტური", en: "Gonio Tour" } }], getCachedPlaces: async () => [] } });
mock.module(at("server/serverStore.js"), {
  exports: {
    SERVER_TIME: "now",
    createDoc: async (_c, id, data) => {
      if (firestoreDown) throw new Error("down");
      return docs[id] ? false : ((docs[id] = data), true);
    },
    readDoc: async (_c, id) => docs[id] || null,
  },
});
mock.module(at("server/bookingBackup.js"), { exports: { readBackup: async () => null, saveBackup: async () => false } });
mock.module(at("server/pushDevices.js"), { exports: { pushNewBooking: async (b) => void pushed.push(b.bookingId) } });
mock.module(at("ai/json.ts"), {
  exports: {
    aiReady: () => true, allModels: () => [], keyEndings: () => ({}),
    generateJson: async (req) => (calls.push(req), { json: answers.shift(), model: "s", provider: "s", attempts: [] }),
  },
});

const { answerNewMessages, chatBookingForm } = await import("../../app/lib/server/inboxAi.js");
const { chatOrders } = await import("../../app/lib/server/chatBookings.js");
const { parseManualBooking } = await import("../../app/lib/server/newBookings.js");

const realTimeout = globalThis.setTimeout;
let tick = 0;
async function manager(text) {
  chats[MANAGER].push({ id: `m${++tick}`, direction: "in", type: "text", text, timestamp: Date.now() - 40000 + tick });
  globalThis.setTimeout = (fn) => realTimeout(fn, 0);
  try {
    await answerNewMessages([{ channel: "whatsapp", id: MANAGER }]);
  } finally {
    globalThis.setTimeout = realTimeout;
  }
}
const relay = (patch = {}) => ({ relay: true, request: 1, reply: "Your trip is confirmed.", decision: "other", booked: true, ...patch });
const read = (patch = {}) => ({
  confirmed: true, kind: "transfer", tourNumber: 0, route: "", group: false, from: "Tbilisi Airport", to: "Gudauri Lodge",
  date: DATE, time: "14:30", adults: 12, children: 0, vehicle: "sprinter", price: 700, currency: "GEL", name: "", phone: "", email: "", notes: "", ...patch,
});
const stored = () => Object.values(docs);

test("confirmed: the transfer is stored, the phones, the owner and the manager are told", async () => {
  answers = [relay(), read()];
  await manager("დადასტურებულია");
  assert.equal(stored().length, 1);
  const [b] = stored();
  assert.equal(b.status, "confirmed");
  assert.equal(b.type, "transfer");
  assert.deepEqual([b.trip.date, b.trip.time, b.trip.totalPeople, b.trip.vehicle], [DATE, "14:30", 12, "sprinter"]);
  assert.equal(b.pricing.totalPrice, 700);
  assert.equal(b.source.source, "whatsapp");
  assert.deepEqual([b.customer.fullName, b.customer.phone], ["Ann", `+${CUSTOMER}`]);
  assert.deepEqual(pushed, [b.bookingId]);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^Your booking is confirmed!/);
  const said = toManager.join("\n");
  assert.match(said, new RegExp(b.bookingId));
  assert.match(said, new RegExp(`7 თებერვალი ${NEXT_YEAR}`));
  assert.doesNotMatch(said, /Ann|447700900000/);
  assert.match(telegram.join("\n"), /Ann/);
});

test("said twice: still one booking; cancelled since: a new one", async () => {
  answers = [relay(), read(), relay(), read(), relay(), read()];
  await manager("დადასტურებულია");
  await manager("კი, დადასტურებულია");
  assert.equal(stored().length, 1);
  assert.match(calls[2].system, /Saved in our bookings already/);
  stored()[0].status = "cancelled";
  await manager("ისევ დადასტურდა");
  assert.equal(stored().length, 2);
});

test("only a price approved, or the second reading disagrees: nothing is stored", async () => {
  const r = config.manager_requests.items[0];
  r.summary = "ხალხი: 12";
  r.offer = { ...r.offer, status: "waiting", price: undefined, text: "The price is {PRICE}.", dueAt: Date.now() + 1e6 };
  answers = [relay({ decision: "approve" })];
  await manager("კი");
  assert.equal(calls.length, 1);
  assert.match(toCustomer[0], /700/);
  answers = [relay(), read({ confirmed: false })];
  await manager("ალბათ კი");
  assert.equal(stored().length, 0);
  assert.match(telegram.at(-1), /დარწმუნებული არ არის/);
});

test("the customer agreed and the offer still waits: the confirmation books, the price is not sent again", async () => {
  Object.assign(config.manager_requests.items[0].offer, { status: "waiting", price: undefined, text: "The price is {PRICE}." });
  answers = [relay({ decision: "approve" }), read()];
  await manager("დადასტურებულია");
  assert.equal(stored().length, 1);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^Your booking is confirmed!/);
  assert.equal(config.manager_requests.items[0].offer.status, "sent");
});

test("a missing date is asked for, not made up; then it is booked", async () => {
  answers = [relay(), read({ date: "" })];
  await manager("დადასტურებულია");
  assert.equal(stored().length, 0);
  assert.match(toManager.at(-1), /აკლია: თარიღი/);
  answers = [relay({ relay: false, reply: "" }), read()];
  await manager("7 თებერვალი");
  assert.match(calls[2].system, /not saved yet; missing: თარიღი/);
  assert.equal(stored().length, 1);
  assert.ok(!config.manager_requests.items[0].bookingMissing);
});

test("what nobody wrote is dropped: a past date, a made-up price, phone and name", async () => {
  answers = [read({ date: "2020-02-07", price: 999, phone: "+995555123456", name: "Bob", adults: 0, vehicle: "limousine" })];
  const { form, missing } = await chatBookingForm("whatsapp", CUSTOMER);
  assert.equal(form.price, 700);
  assert.equal(form.name, "Ann");
  assert.equal(form.phone, `+${CUSTOMER}`);
  assert.equal(form.vehicle, "");
  assert.deepEqual(missing, ["თარიღი", "ხალხის რაოდენობა"]);
});

test("tours: one of the site's, and an individual route", async () => {
  answers = [relay(), read({ kind: "tour", tourNumber: 1, group: true })];
  await manager("დადასტურებულია");
  assert.deepEqual([stored()[0].tourId, stored()[0].tourTitle, stored()[0].tourType], ["gonio", "Gonio Tour", "group"]);
  docs = {};
  config.chat_bookings = null;
  answers = [relay(), read({ kind: "tour", tourNumber: 0, route: "Batumi, Martvili, Kutaisi" })];
  await manager("დადასტურებულია");
  assert.deepEqual([stored()[0].tourId, stored()[0].tourTitle, stored()[0].tourType], ["", "Individual tour: Batumi, Martvili, Kutaisi", "private"]);
});

test("the database refuses it: the manager and the owner hear that it is not saved", async () => {
  firestoreDown = true;
  answers = [relay(), read()];
  await manager("დადასტურებულია");
  assert.match(toManager.at(-1), /ვერ მოხერხდა/);
  assert.match(telegram.join("\n"), /დაამატეთ ხელით/);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^Your booking is confirmed!/);
});

test("the form's list holds the orders that are not booked yet", async () => {
  assert.deepEqual((await chatOrders()).map((o) => o.name), ["Ann"]);
  answers = [relay(), read()];
  await manager("დადასტურებულია");
  assert.deepEqual(await chatOrders(), []);
});

test("an individual tour typed in by hand needs its route", () => {
  const f = { type: "tour", tourType: "custom", tourId: "x", date: DATE, name: "A", adults: 2, language: "ka" };
  assert.throws(() => parseManualBooking(f, "b"), /მარშრუტი/);
  const b = parseManualBooking({ ...f, tourTitle: "სვანეთი" }, "b");
  assert.deepEqual([b.tourTitle, b.tourType, b.tourId], ["ინდივიდუალური ტური: სვანეთი", "private", ""]);
});
