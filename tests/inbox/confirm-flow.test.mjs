// The chats of 27 December 2026, end to end: a transfer from Batumi Airport for
// tomorrow. The customer was asked twice for what they had written and never
// for the time, the manager got the same request twice and was asked for a
// price the customer already had, and the booking was stored with price 0.
// The model, the database, Firestore and Meta are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

process.env.AGENT_PILOT = "0";
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const MANAGER = "995599000000";
const CUSTOMER = "447700900000";
const TOMORROW = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Tbilisi" });

const replies = [];
let config, chats, conversation, handled, drafts, toManager, toCustomer, telegram, answers, calls, docs, during, clock, authors;
beforeEach(() => {
  authors = [];
  config = { ai: { mode: "auto", forward: { enabled: true, phone: MANAGER, name: "M" } } };
  chats = { [CUSTOMER]: [], [MANAGER]: [] };
  conversation = { channel: "whatsapp", id: CUSTOMER, profileName: "Ann" };
  handled = {};
  [drafts, toManager, toCustomer, telegram, answers, calls] = [[], [], [], [], [], []];
  docs = {};
  during = null;
  clock = Date.now() - 60 * 1000;
});
const add = (id, m) => chats[id].push({ id: `m${++clock}`, type: "text", timestamp: clock, ...m });

mock.module(at("server/inboxStore.js"), {
  exports: {
    claimAiTurn: async (_c, id, t) => ((handled[id] || 0) >= t ? false : ((handled[id] = t), true)),
    claimFollowUp: async () => false, claimLock: async () => true, releaseLock: async () => {},
    listAwaitingCustomer: async () => [], listContacts: async () => ({}), countTeamMessagesAfter: async () => 0,
    listConversations: async () => [conversation],
    getConfig: async (k) => config[k] || null,
    setConfig: async (k, v, { replace } = {}) => void (config[k] = replace ? v : { ...config[k], ...v }),
    setConfigEntry: async (k, f, id, v) => void (config[k] = { ...config[k], [f]: { ...config[k]?.[f], [id]: v } }),
    getConversation: async (channel, id) => (id === CUSTOMER ? { ...conversation, aiHandledAt: handled[id] || 0 } : { channel, id, profileName: "M", aiHandledAt: handled[id] || 0, lastIncomingAt: Date.now() }),
    listMessages: async (_c, id, n) => (chats[id] || []).slice(-n),
    listMessagesBetween: async () => [], listTeamMessagesAfter: async () => [], listTeamReplies: async () => [],
    markRequestForwarded: async (_c, _id, s) => void Object.assign(conversation, { requestForwardedAt: Date.now(), requestSummary: s }),
    noteAiModel: async (_c, _id, by) => void authors.push(by), setAiDraft: async (_c, _id, text) => void drafts.push(text), setRequestDraft: async () => {}, teamMessageTimeFromEnd: async () => 0,
  },
});
mock.module(at("server/whatsapp.js"), {
  exports: {
    digits: (s) => String(s || "").replace(/\D/g, ""),
    createTemplate: async () => {}, getTemplate: async () => null, downloadMedia: async () => null,
    sendPhoto: async () => ({}), sendTemplate: async () => ({ id: "t" }),
    sendText: async ({ to, text, replyTo }) => {
      replies.push(replyTo);
      (to === MANAGER ? toManager : toCustomer).push(text);
      add(to, { direction: "out", source: "ai", text });
      return { id: chats[to].at(-1).id };
    },
  },
});
mock.module(at("server/messenger.js"), { exports: { sendText: async (...a) => {
  const [first, second] = a;
  const { to, text } = typeof first === "object" ? first : { to: first, text: second };
  toCustomer.push(text);
  add(to, { direction: "out", source: "ai", text });
  return { id: chats[to].at(-1).id };
}, sendPhoto: async () => {} } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async (t) => void telegram.push(t) } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "" } });
mock.module(at("server/siteBrief.js"), { exports: { buildSiteBrief: async () => "" } });
mock.module(at("server/cachedData.js"), { exports: { getCachedTours: async () => [], getCachedPlaces: async () => [] } });
mock.module(at("server/serverStore.js"), {
  exports: { SERVER_TIME: "now", createDoc: async (_c, id, data) => (docs[id] ? false : ((docs[id] = data), true)), readDoc: async (_c, id) => docs[id] || null },
});
mock.module(at("server/bookingBackup.js"), { exports: { readBackup: async () => null, saveBackup: async () => false } });
mock.module(at("server/pushDevices.js"), { exports: { pushNewBooking: async () => {} } });
mock.module(at("ai/json.ts"), {
  exports: {
    aiReady: () => true, allModels: () => [], keyEndings: () => ({}),
    generateJson: async (req) => {
      calls.push(req);
      const json = answers.shift();
      if (!json) throw new Error("no answer prepared");
      during?.();
      during = null;
      return { json, model: "s", provider: "s", attempts: [] };
    },
  },
});

const { answerNewMessages, answerResumed, noteTeamMessages } = await import("../../app/lib/server/inboxAi.js");
const { saveForwardSettings, sendBookingToManager } = await import("../../app/lib/server/tourRequests.js");
const { bookingConfirmedText, besidesConfirmation } = await import("../../app/lib/ai/bookingConfirmed.ts");
const { finalWord, mayConfirm } = await import("../../app/lib/server/chatBookings.js");

const realTimeout = globalThis.setTimeout;
async function fast(run) {
  globalThis.setTimeout = (fn) => realTimeout(fn, 0);
  try {
    await run();
  } finally {
    globalThis.setTimeout = realTimeout;
  }
}
const writes = (id) => async (text) => {
  add(id, { direction: "in", source: "customer", text });
  await fast(() => answerNewMessages([{ channel: "whatsapp", id }]));
};
const customer = writes(CUSTOMER);
const manager = writes(MANAGER);
// The owner answers from the phone, the app or the site.
async function owner(text, source = "phone") {
  add(CUSTOMER, { direction: "out", source, text });
  await fast(() => noteTeamMessages([{ channel: "whatsapp", id: CUSTOMER, text, at: clock }]));
}

const ASK = "ტრანსფერი მჭირდება ბათუმის აეროპორტიდან ჰილტონში ბათუმში";
const PRICE = "ბათუმის აეროპორტიდან ბათუმამდე სედანის ფასია 50 ₾. რა თარიღში გჭირდებათ და რამდენი ადამიანი იქნებით?";
const AGAIN = "მოგვწერეთ თარიღი და მგზავრების რაოდენობა, რომ დეტალები შევათანხმოთ!";
const reply = (patch = {}) => ({
  language: "Georgian", reply: PRICE, handoff: false, requestReady: false, requestSummary: "", tripKind: "transfer", tripDate: "", tripTime: "", people: 0,
  vehicle: "", from: "Batumi Airport", to: "Batumi", oneWay: true, offerItems: [], offerText: "", newDetails: "", ...patch,
});
const SUMMARY = "ტრანსფერი: ბათუმის აეროპორტი - ჰილტონი ბათუმი; თარიღი: 28 დეკემბერი; ხალხი: 3";
const ready = (patch = {}) => reply({ reply: "გმადლობთ, მოთხოვნა მივიღეთ.", requestReady: true, requestSummary: SUMMARY, tripDate: TOMORROW, people: 3, ...patch });
const form = (patch = {}) => ({
  confirmed: true, kind: "transfer", tourNumber: 0, route: "", group: false, from: "ბათუმის აეროპორტი", to: "ჰილტონი ბათუმი",
  date: TOMORROW, time: "15:30", adults: 3, children: 0, vehicle: "sedan", price: 0, currency: "GEL", name: "", phone: "", email: "", notes: "", ...patch,
});
const stored = () => Object.values(docs);
const count = (text, word) => text.split(word).length - 1;

// The chat up to the forwarded request.
async function orders() {
  answers = [reply()];
  await customer(ASK);
  answers = [reply({ reply: AGAIN }), reply({ reply: AGAIN })];
  await customer("ხვალ 3 ადამიანი");
  answers = [ready({ tripTime: "15:30" })];
  await customer("15:30-ზე ჩამოვფრინდები");
}

test("the date and the people are never asked twice; the landing time is asked, once", async () => {
  answers = [reply()];
  await customer(ASK);
  // Both drafts ask again: the question for what is really missing goes instead.
  answers = [reply({ reply: AGAIN }), reply({ reply: AGAIN })];
  await customer("ხვალ 3 ადამიანი");
  assert.match(calls[1].system, new RegExp(`already told us: date .*${TOMORROW}.*3 people`));
  assert.match(calls[2].system, /has already told us/);
  assert.equal(toCustomer.at(-1), "გთხოვთ, მოგვწეროთ ჩამოფრენის დრო და რეისის ნომერი.");
  assert.equal(toManager.length, 0);

  // Ready without a time is not forwarded either, unless it was asked before.
  answers = [ready()];
  await customer("ჯერ არ ვიცი დრო");
  assert.equal(toManager.length, 1);
  assert.match(toManager[0], /🕒 დრო ჯერ არ უთქვამს/);
});

test("the manager gets one request, with the price the customer has, and only has to confirm", async () => {
  await orders();
  assert.equal(toCustomer.at(-1), "გმადლობთ! თქვენი მონაცემები მენეჯერს გადავეცი, ფასია 50 ₾. ავტომობილის ფოტოსაც მალე გამოგიგზავნით 🚗");
  assert.equal(toManager.length, 1);
  assert.match(toManager[0], /^🚘 მოთხოვნა ტრანსფერზე – ბათუმის აეროპორტი → ჰილტონი ბათუმი\n👤 Ann · WhatsApp\n📅 .+ · 🕒 15:30\n👥 3 · 🚗 სედანი\n💰 50 ₾ · კლიენტმა ფასი იცის\n✅ მომწერეთ „დადასტურებულია“ ან სხვა ფასი\.\n\n📷 /);
  // Only the cars of that type are offered for the photo.
  assert.doesNotMatch(toManager[0], /Sprinter|Jeep|გამარჯობა|447700900000/);

  // The same facts in other words, half in English: the manager hears nothing.
  answers = [ready({ reply: "ყველაფერი ჩავინიშნეთ.", tripTime: "15:30", requestSummary: `Transfer: Batumi Airport - Hiltone Batumi; Date: ${TOMORROW}; People: 3`, newDetails: "ხვალ, 3 ადამიანი" })];
  await customer("ხვალისტვის მჭირდება სა ვართ 3 ადამიანიი");
  assert.equal(toManager.length, 1);

  // A real change goes, says what changed, and is in Georgian.
  answers = [ready({ reply: "ჩავინიშნეთ.", people: 4, tripTime: "15:30", requestSummary: `Transfer: Batumi Airport - Hilton Batumi; Date: ${TOMORROW}; People: 4` })];
  await customer("უკაცრავად, 4 ადამიანი ვიქნებით");
  assert.equal(toManager.length, 2);
  // One short line, in reply to the first message.
  assert.match(toManager[1], /^✏️ ცვლილება – Ann · [^\n]*ბათუმი\n👥 4$/);
  assert.equal(replies.at(-1), config.manager_requests.items[0].messageIds.at(-1));
});

test("price and photo in one message: „კი“ is about the price, a number picks the car", async () => {
  await orders();
  toCustomer.length = 0;
  const ask = () => config[Object.keys(config).find((k) => config[k]?.items?.[0]?.withRequest)].items[0];
  assert.equal(ask().status, "waiting");
  answers = [{ relay: false, request: 1, reply: "", decision: "other", booked: false, photos: "none", cars: [] }, form()];
  await manager("დადასტურებულია");
  assert.equal(stored().length, 1);
  assert.equal(ask().status, "waiting");
});

test("a booking from the site goes to the manager in the short form; the answer to it goes to the owner", async () => {
  const booking = {
    bookingId: "GT-1", type: "tour", status: "confirmed", tourTitle: "ბათუმიდან: გოდერძის თოვლის ტური — ზამთრის ჯიპ-ტური", source: { source: "getyourguide" },
    customer: { fullName: "John Smith", phone: "+447700900111", email: "j@x.com" }, trip: { date: "2026-12-30", time: "10:00", totalPeople: 2, pickup: "Hilton" }, notes: {}, pricing: { totalPrice: 600, currency: "GEL" },
  };
  await orders();
  [toManager.length, toCustomer.length, telegram.length] = [0, 0, 0];
  assert.equal(await sendBookingToManager(booking), true);
  assert.equal(toManager[0], "🆕 ჯავშანი ტურზე – გოდერძის თოვლის ტური\n👤 John Smith · GetYourGuide\n📅 30 დეკემბერი 2026 · 🕒 10:00\n👥 2\n📍 Hilton\n💰 600 ₾\n№ GT-1 · დადასტურებულია");
  calls.length = 0;
  await manager("კარგი, მე წავიყვან");
  assert.equal(calls.length, 0);
  assert.deepEqual(toCustomer, []);
  assert.match(telegram[0], /მე წავიყვან[\s\S]*GT-1/);
  // Switched off: nothing goes.
  config.ai.forward.enabled = false;
  assert.equal(await sendBookingToManager(booking), false);
  assert.equal(toManager.length, 2);
});

test("the switch keeps the number, the form keeps the switch", async () => {
  await saveForwardSettings({ enabled: false });
  assert.deepEqual(config.ai.forward, { enabled: false, phone: MANAGER, name: "M" });
  await saveForwardSettings({ phone: MANAGER, name: "N" });
  assert.deepEqual(config.ai.forward, { enabled: false, phone: MANAGER, name: "N" });
});

test("Messenger: the phone number is asked for once, with the price", async () => {
  const id = "777";
  chats[id] = [];
  const says = async (text) => {
    add(id, { direction: "in", source: "customer", text });
    await fast(() => answerNewMessages([{ channel: "messenger", id }]));
  };
  answers = [reply()];
  await says(ASK);
  assert.match(toCustomer[0], /50 ₾[\s\S]*\nგთხოვთ, მოგვწეროთ თქვენი WhatsApp-ის ნომერიც/);
  answers = [reply({ reply: "სედანი 50 ₾ ღირს მთლიან მანქანაზე." })];
  await says("მთლიანად?");
  assert.doesNotMatch(toCustomer[1], /WhatsApp|გიდო/);
});

test("„დაადასტურე ტური“ once is enough: booked with the price we offered, one message back", async () => {
  await orders();
  toManager.length = 0;
  toCustomer.length = 0;
  // The model takes it for a message to pass on, and finds no price.
  answers = [{ relay: false, request: 1, reply: "", decision: "other", booked: false }, form({ confirmed: false })];
  await manager("დაადასტურე ტური");
  assert.equal(stored().length, 1);
  assert.equal(stored()[0].pricing.totalPrice, 50);
  assert.deepEqual([stored()[0].trip.date, stored()[0].trip.time, stored()[0].trip.totalPeople], [TOMORROW, "15:30", 3]);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^თქვენი ჯავშანი დადასტურდა! ✅\n\n• ტრანსფერი: ბათუმის აეროპორტი → ჰილტონი ბათუმი\n• თარიღი: \d+ [ა-ჰ]+ 20\d\d, 15:30\n• ადამიანების რაოდენობა: 3\n• მანქანა: სედანი\n• ფასი: 50 ₾\n\nგმადლობთ/);
  assert.equal(toManager.length, 1);
  assert.match(toManager[0], /გადავეცით[\s\S]*ჩავწერე[\s\S]*ფასი: 50 ₾/);
  assert.equal(count(toManager[0], "📅"), 1);
});

test("confirmed again in other words: the customer has one confirmation and is never asked to confirm", async () => {
  await orders();
  toCustomer.length = 0;
  const again = "ტური დადასტურებულია: 28 დეკემბერი, 3 ადამიანი, მანქანა Jeep, ფასი 50 ₾. გთხოვთ, დაადასტუროთ.";
  answers = [{ relay: true, request: 1, reply: again, decision: "other", booked: true }, form()];
  await manager("კი დადასტურებულია 28 ში 3 კაცი");
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^თქვენი ჯავშანი დადასტურდა!/);
  assert.doesNotMatch(toCustomer[0], /გთხოვთ|Jeep/);

  toManager.length = 0;
  answers = [{ relay: true, request: 1, reply: again, decision: "other", booked: true }, form()];
  await manager("სედანი 50 ლარი დადასტურებულია");
  assert.equal(toCustomer.length, 1);
  assert.deepEqual(toManager, ["✅ ეს ჯავშანი უკვე ჩაწერილია და კლიენტსაც დადასტურებული აქვს."]);

  // Something new still goes, without the question to confirm.
  answers = [{ relay: true, request: 1, reply: "მძღოლი ტერმინალის გასასვლელთან დაგხვდებათ. გთხოვთ, დაადასტუროთ.", decision: "other", booked: false }];
  await manager("მძღოლი გასასვლელთან იქნება");
  assert.equal(toCustomer[1], "მძღოლი ტერმინალის გასასვლელთან დაგხვდებათ.");
  assert.equal(stored().length, 1);
});

test("no price yet: the manager is asked for it, then the customer gets everything in one message", async () => {
  add(CUSTOMER, { direction: "in", source: "customer", text: "გოდერძის ტური ხვალ, 3 ადამიანი, ჰილტონიდან" });
  config.manager_requests = { items: [{ channel: "whatsapp", id: CUSTOMER, summary: "გოდერძის ტური", language: "Georgian", at: Date.now(), messageIds: [] }] };
  const tour = (patch) => form({ kind: "tour", route: "გოდერძი", from: "Hilton Batumi", to: "", time: "", vehicle: "", ...patch });
  answers = [{ relay: true, request: 1, reply: "ტური დადასტურებულია.", decision: "other", booked: true }, tour()];
  await manager("დადასტურებულია");
  assert.deepEqual(toCustomer, []);
  assert.match(toManager.at(-1), /აკლია: ფასი/);
  // Whatever the model makes of the answer, it completes the booking.
  answers = [{ relay: true, request: 1, reply: "ფასი 500 ₾. გთხოვთ, დაადასტუროთ.", decision: "new_price", price: 500, booked: false }, tour({ confirmed: false, vehicle: "jeep", price: 500 })];
  await manager("ჯიპი 500 ლარი");
  assert.equal(stored().length, 1);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /დადასტურდა! ✅\n\n• ტური: გოდერძი\n[\s\S]*• აყვანა: Hilton Batumi\n• მანქანა: ჯიპი 4x4\n• ფასი: 500 ₾\n/);
});

test("the confirmation in every language", () => {
  const trip = { type: "tour", tourTitle: "Goderdzi", pickup: "Hilton", vehicle: "jeep", date: "2026-12-28", time: "10:00", adults: 2, children: 1, price: 500, currency: "GEL" };
  for (const code of ["ka", "en", "ru", "uk", "tr", "ar", "he"]) {
    const text = bookingConfirmedText(trip, code);
    assert.match(text, /2026/);
    assert.match(text, /500 ₾/);
    assert.doesNotMatch(text, /undefined|null|[?؟]/);
  }
  assert.match(bookingConfirmedText({ ...trip, currency: "USD" }, "de"), /^Your booking is confirmed! ✅\n\n• Tour: Goderdzi\n• Date: 28 December 2026, 10:00\n• People: 3\n• Pickup: Hilton\n• Car: 4x4 jeep\n• Price: 500 \$/);
  assert.equal(besidesConfirmation("Your trip is confirmed. Please take warm clothes."), "Please take warm clothes.");
});

test("the customer writes on while the answer is being written: only the newer message is answered", async () => {
  answers = [reply({ reply: "გამარჯობა! რით შეგვიძლია დაგეხმაროთ?" })];
  add(CUSTOMER, { direction: "out", source: "ai", text: "ნახვამდის!" });
  during = () => add(CUSTOMER, { direction: "in", source: "customer", text: ASK });
  await customer("გამარჯობათ");
  assert.deepEqual(toCustomer, []);
  answers = [reply()];
  await fast(() => answerNewMessages([{ channel: "whatsapp", id: CUSTOMER }]));
  assert.deepEqual(toCustomer, [PRICE]);
});

test("the owner answers: the assistant is silent for 4 hours, also when it was just writing", async () => {
  answers = [reply()];
  during = () => add(CUSTOMER, { direction: "out", source: "phone", text: "გამარჯობა, ახლავე გიპასუხებთ" });
  await customer(ASK);
  assert.deepEqual(toCustomer, []);
  await customer("კარგი, გელოდებით");
  assert.deepEqual(toCustomer, []);
  const mine = chats[CUSTOMER].find((m) => m.source === "phone");
  mine.timestamp = Date.now() - 3.9 * 3600 * 1000;
  await customer("აქ ხართ?");
  assert.deepEqual(toCustomer, []);
  mine.timestamp = Date.now() - 4.1 * 3600 * 1000;
  answers = [reply()];
  await customer("რა ღირს?");
  assert.equal(toCustomer.length, 1);
});

test("one open request: the manager's answer is for it, nobody asks which one", async () => {
  await orders();
  [toManager.length, toCustomer.length] = [0, 0];
  answers = [{ relay: true, request: 0, reply: "მძღოლი აეროპორტში დაგხვდებათ.", decision: "other", booked: false }];
  await manager("მძღოლი აეროპორტში დახვდება");
  assert.deepEqual(toCustomer, ["მძღოლი აეროპორტში დაგხვდებათ."]);
  assert.doesNotMatch(toManager.join("\n"), /რომელ/);
});

test("every message to a customer is kept with the model that wrote it, or as our fixed text", async () => {
  answers = [reply()];
  await customer(ASK);
  assert.deepEqual([toCustomer, authors], [[`გამარჯობა! მე ვარ გიდო, Georgia Trips-ის ვირტუალური ასისტენტი. ${PRICE}`], ["s"]]);
  // The model asked again for what was written: our own words went instead.
  answers = [reply({ reply: AGAIN }), reply({ reply: AGAIN })];
  await customer("ხვალ 3 ადამიანი");
  assert.notEqual(toCustomer[1], AGAIN);
  assert.equal(authors[1], "fixed:s");
  // No model at all.
  chats[CUSTOMER] = [];
  await customer("გამარჯობა");
  assert.equal(authors[2], "fixed");
});

test("switched on again by the owner: the waiting customer is answered at once, until the owner writes again", async () => {
  add(CUSTOMER, { direction: "in", source: "customer", text: ASK });
  add(CUSTOMER, { direction: "out", source: "site", text: "ერთი წუთით" });
  await customer("რა ღირს?");
  assert.deepEqual(toCustomer, []);

  Object.assign(conversation, { aiResumedAt: clock, lastIncomingAt: Date.now() });
  answers = [reply()];
  await answerResumed("whatsapp", CUSTOMER);
  assert.deepEqual(toCustomer, [PRICE]);
  await answerResumed("whatsapp", CUSTOMER);
  assert.equal(toCustomer.length, 1, "nothing new to answer");

  add(CUSTOMER, { direction: "out", source: "phone", text: "მე გიპასუხებთ" });
  await customer("კარგი, გელოდებით");
  assert.equal(toCustomer.length, 1);
});

test("switched on again: no answer when the owner wrote last, or to yesterday's message", async () => {
  add(CUSTOMER, { direction: "in", source: "customer", text: ASK });
  Object.assign(conversation, { aiResumedAt: Date.now(), lastIncomingAt: Date.now() - 25 * 3600 * 1000 });
  await answerResumed("whatsapp", CUSTOMER);
  add(CUSTOMER, { direction: "out", source: "site", text: "50 ლარი" });
  conversation.lastIncomingAt = Date.now();
  await answerResumed("whatsapp", CUSTOMER);
  assert.deepEqual(toCustomer, []);
  assert.equal(calls.length, 0);
});

test("the manager's answer in a chat the owner has taken over waits as a draft", async () => {
  await orders();
  add(CUSTOMER, { direction: "out", source: "site", text: "ერთი წუთით" });
  toCustomer.length = 0;
  answers = [{ relay: true, request: 1, reply: "15:30-ზე მძღოლი დაგხვდებათ.", decision: "other", booked: false }];
  await manager("მძღოლი იქნება");
  assert.deepEqual(toCustomer, []);
  assert.deepEqual(drafts, ["15:30-ზე მძღოლი დაგხვდებათ."]);
});

test("the owner confirms to the customer, in any words: booked once, with the price from the chat", async () => {
  await orders();
  answers = [form()];
  await owner("მოგესალმებით, ხვალ 15:30-ზე ჩვენი მძღოლი დაგხვდებათ");
  assert.equal(stored().length, 1);
  assert.equal(stored()[0].pricing.totalPrice, 50);
  assert.match(calls.at(-1).turns[0].text, /Our team's message now, to this customer/);
  assert.match(telegram.at(-1), /თქვენ დაუდასტურეთ/);
  answers = [form()];
  await owner("დადასტურებულია", "site");
  assert.equal(stored().length, 1);
});

test("the owner's other messages book nothing; most do not even cost a model call", async () => {
  await orders();
  const before = calls.length;
  await owner("სედანი 50 ლარი ღირს");
  await owner("გამარჯობა");
  assert.equal(calls.length, before);
  answers = [form({ confirmed: false })];
  await owner("ჯავშანს საღამოს დაგიდასტურებთ");
  assert.equal(stored().length, 0);
  assert.equal(telegram.filter((t) => /დარწმუნებული/.test(t)).length, 0);
});

test("the owner confirms before the date is known: it is booked when the customer writes it", async () => {
  add(CUSTOMER, { direction: "in", source: "customer", text: `${ASK}, 3 ადამიანი` });
  answers = [form({ date: "", time: "" })];
  await owner("კარგი, დადასტურებულია, 50 ₾. რომელ დღეს გნებავთ?");
  assert.equal(stored().length, 0);
  assert.match(telegram.at(-1), /აკლია: თარიღი/);
  answers = [form({ confirmed: false })];
  await customer("ხვალ 15:30-ზე");
  assert.equal(stored().length, 1);
  assert.equal(stored()[0].pricing.totalPrice, 50);
  assert.deepEqual(toCustomer, []);
  // Settled: the next message is not read for it any more.
  const before = calls.length;
  await customer("მადლობა");
  assert.equal(calls.length, before);
});

test("the words of a confirmation", () => {
  for (const t of ["დადასტურებულია", "დაადასტურე ტური", "დადასტირე", "კი, დაუდასტურე", "ჩაწერე", "daadasture", "Confirmed", "подтверждено"]) assert.equal(finalWord(t), true, t);
  for (const t of ["კი", "50 ლარი", "არ დაადასტურო", "როდის დავადასტურო?", "საღამოს დაგიდასტურებთ", "თუ თანახმაა, დაადასტურე", "დადასტურება მჭირდება", "not confirmed"]) assert.equal(finalWord(t), false, t);
  assert.equal(mayConfirm("კი", "ჯავშანი დადასტურებულია?"), true);
  assert.equal(mayConfirm("კი", "გაქვთ ტურები?"), false);
});
