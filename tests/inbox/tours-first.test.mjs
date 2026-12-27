// The chat of 27 December 2026, 15:23: a customer asked for a tour to Goderdzi
// for tomorrow and was passed to the manager for a price, though the site has
// that tour with its price. Our own tour is offered first; a trip unlike any of
// ours is asked about in full before it goes to the manager.
// The model, the database, Firestore and Meta are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

import { SAMPLES } from "../../app/lib/server/devSamples.js";

process.env.AGENT_PILOT = "0";
// The site's own tours, with two more to Goderdzi that it has.
const goderdzi = SAMPLES.tours[0];
const more = (id, ka, en, patch) => ({ ...goderdzi, id, slug: id, title: { ka, en, ru: en, tr: en, ar: en }, isHotOffer: false, ...patch });
const TOURS = [
  ...SAMPLES.tours,
  more("goderdzi-ski-day", "თოვლიანი გოდერძი: სათხილამურო დღე ბათუმიდან", "Snowy Goderdzi: a Ski Day from Batumi", { groupMax: 19, privateVehiclePrices: { sedan: 400, minivan: 500 } }),
  more("goderdzi-green-lake", "ზემო აჭარის ალპები: გოდერძის უღელტეხილი, მწვანე ტბა და სხალთის მონასტერი", "Alps of Upper Adjara: Goderdzi Pass, Green Lake and Skhalta Monastery", { groupMax: 19, privateVehiclePrices: { jeep: 450 } }),
];
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const MANAGER = "995599000000";
const CUSTOMER = "447700900000";
const TOMORROW = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Tbilisi" });

let config, chats, conversation, handled, drafts, toManager, toCustomer, telegram, answers, calls, docs, during, clock;
beforeEach(() => {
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
    noteAiModel: async () => {}, setAiDraft: async (_c, _id, text) => void drafts.push(text), setRequestDraft: async () => {}, teamMessageTimeFromEnd: async () => 0,
  },
});
mock.module(at("server/whatsapp.js"), {
  exports: {
    digits: (s) => String(s || "").replace(/\D/g, ""),
    createTemplate: async () => {}, getTemplate: async () => null, downloadMedia: async () => null,
    sendPhoto: async () => ({}), sendTemplate: async () => ({ id: "t" }),
    sendText: async ({ to, text }) => {
      (to === MANAGER ? toManager : toCustomer).push(text);
      add(to, { direction: "out", source: "ai", text });
      return { id: chats[to].at(-1).id };
    },
  },
});
mock.module(at("server/messenger.js"), { exports: { sendText: async () => {}, sendPhoto: async () => {} } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async (t) => void telegram.push(t) } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "" } });
mock.module(at("server/siteBrief.js"), { exports: { buildSiteBrief: async () => "" } });
mock.module(at("server/cachedData.js"), { exports: { getCachedTours: async () => TOURS, getCachedPlaces: async () => SAMPLES.places } });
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

const { answerNewMessages } = await import("../../app/lib/server/inboxAi.js");
const { matchTours, toursNamed } = await import("../../app/lib/ai/tourOffer.ts");
const { tourCatalog } = await import("../../app/lib/server/tourCatalog.js");
const { onlyAsks, tripFacts } = await import("../../app/lib/ai/tripFacts.ts");
const { polish, badGeorgian } = await import("../../app/lib/ai/polish.ts");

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

const BAD = "რა რაოდენობის მგზავრები იქნება და რომელ ავტომობილის ტიპს გირჩევნიათ?";
const reply = (patch = {}) => ({
  language: "Georgian", reply: BAD, handoff: false, requestReady: false, requestSummary: "", tripKind: "tour", tripDate: TOMORROW, tripTime: "", people: 0,
  vehicle: "", from: "", to: "", oneWay: false, tourTitle: "", tourTitles: [], places: "", days: 0, pickup: "", offerItems: [], offerText: "", newDetails: "", ...patch,
});
const SNOW = "From Batumi: Goderdzi Snow Tour — Winter 4x4 Jeep Day Trip to Mountain Adjara";
const ASK = "შეგიძლიათ ტური დამიჯავნოთ გოდერძის ხვალისთვის?";

test("the real chat: our Goderdzi tour with its price first, then the order goes to the manager with that price", async () => {
  answers = [reply({ tourTitles: [SNOW] })];
  await customer(ASK);
  assert.equal(calls.length, 1);
  assert.match(calls[0].system, /Tours of ours that seem to fit[^\n]*Goderdzi Snow Tour/);
  assert.equal(toManager.length, 0);
  assert.equal(toCustomer.length, 1);
  assert.match(toCustomer[0], /^გამარჯობა! მე ვარ გიდო, Georgia Trips-ის ვირტუალური ასისტენტი\.\n\nგვაქვს ასეთი ტური:\nბათუმიდან: გოდერძის თოვლის ტური/);
  assert.match(toCustomer[0], /• ფასი: 600 ₾, ჯიპი 4x4 \(3 ადამიანამდე\)\n• ხანგრძლივობა: 10 საათი\n• დაწყება: 10:00\n• მარშრუტი: ბათუმი – ხულო/);
  assert.match(toCustomer[0], /\/ka\/tours\/from-batumi-goderdzi/);
  assert.match(toCustomer[0], /თუ გაწყობთ, მოგვწერეთ ადამიანების რაოდენობა და აყვანის ადგილი \(სასტუმრო ან მისამართი\)\.$/);

  // The model would forward it without the pickup place: it was asked, and the
  // customer named none, so it is not asked a second time.
  answers = [reply({ reply: "გმადლობთ!", requestReady: true, requestSummary: "ხალხი: 3; მანქანა: ჯიპი ვრანგლერი", people: 3, tourTitle: SNOW, tourTitles: [SNOW] })];
  await customer("3 ჯიპი ვრანგლერი");
  assert.equal(toCustomer.at(-1), "გმადლობთ! თქვენი მონაცემები მენეჯერს გადავეცი, ფასია 600 ₾.");
  assert.equal(toManager.length, 1);
  assert.match(toManager[0], /^🏔️ მოთხოვნა ტურზე – გოდერძის თოვლის ტური\n👤 Ann · WhatsApp\n/);
  assert.match(toManager[0], /💰 600 ₾ · კლიენტმა ფასი იცის/);
  assert.doesNotMatch(toManager[0], /გამოგვიგზავნოთ ფასი/);
  assert.equal(config.manager_requests.items[0].offer.total, 600);
});

test("the model names no tour of ours: the customer's own words find it, before anything is forwarded", async () => {
  answers = [reply({ reply: "გმადლობთ!", requestReady: true, requestSummary: "ადგილი: გოდერძი; აყვანა: ბათუმი", people: 3 })];
  await customer("მინდა გოდერძიზე წასვლა ხვალ, 3 ადამიანი ვართ");
  assert.equal(toManager.length, 0);
  assert.match(toCustomer[0], /რამდენიმე შესაფერისი ტური/);
  assert.match(toCustomer[0], /თოვლის ტური[\s\S]*600 ₾-დან/);
  assert.doesNotMatch(toCustomer[0], /ვარძია/);
  // They choose one of the list: everything about it.
  answers = [reply({ people: 3, tourTitles: ["Snowy Goderdzi: a Ski Day from Batumi"] })];
  await customer("სათხილამურო");
  assert.match(toCustomer[1], /გვაქვს ასეთი ტური:\nთოვლიანი გოდერძი[\s\S]*სედანი \(3 ადამიანამდე\): 400 ₾[\s\S]*მინივენი \(6 ადამიანამდე\): 500 ₾/);
  assert.match(toCustomer[1], /მოგვწერეთ სასურველი მანქანა და აყვანის ადგილი/);
  answers = [reply({ reply: "გმადლობთ!", requestReady: true, requestSummary: "სათხილამურო დღე; ხალხი: 3; აყვანა: ჰილტონი", people: 3, vehicle: "sedan", pickup: "ჰილტონი" })];
  await customer("სედანი, ჰილტონიდან");
  assert.match(toManager[0], /💰 400 ₾ · კლიენტმა ფასი იცის/);
});

test("a trip unlike any of ours: everything is asked before the manager gets it, each thing once", async () => {
  answers = [reply({ reply: "გმადლობთ!", requestReady: true, requestSummary: "ტური ყაზბეგში", places: "ყაზბეგი" })];
  await customer("მინდა ყაზბეგში ტური ხვალ");
  assert.equal(toManager.length, 0);
  assert.equal(toCustomer[0], "გამარჯობა! მე ვარ გიდო, Georgia Trips-ის ვირტუალური ასისტენტი. გთხოვთ, მოგვწეროთ ტურის დღეების რაოდენობა, ადამიანების რაოდენობა და აყვანის ადგილი (სასტუმრო ან მისამართი).");
  answers = [reply({ reply: "გმადლობთ!", requestReady: true, requestSummary: "ადგილები: ყაზბეგი; დღეები: 2; ხალხი: 4; აყვანა: ბათუმი", places: "ყაზბეგი", days: 2, people: 4, pickup: "ბათუმი" })];
  await customer("2 დღით, 4 ადამიანი, ბათუმიდან");
  assert.equal(toManager.length, 1);
  assert.match(toManager[0], /💰 რა ფასი შევთავაზო\?/);
  assert.match(toCustomer.at(-1), /მოთხოვნა მივიღეთ/);
});

test("they do not want ours: no second offer of the same tour, their own trip is asked about", async () => {
  answers = [reply({ tourTitles: [SNOW] })];
  await customer(ASK);
  answers = [reply({ reply: "რისი ნახვა გსურთ?" })];
  await customer("ეს არ მინდა, გოდერძიზე სხვანაირი ტური მინდა");
  assert.doesNotMatch(toCustomer[1], /გვაქვს ასეთი ტური/);
  assert.match(calls[1].system, /already seen our tour/);
  assert.equal(toCustomer[1], "გთხოვთ, მოგვწეროთ სასურველი ადგილები.");
});

test("other languages; a question about the tour is answered, not met with the card again", async () => {
  answers = [reply({ language: "English", reply: "How many people?", tourTitles: [SNOW] })];
  await customer("Hi, can we go to Goderdzi tomorrow? We are 2, staying at the Hilton hotel");
  assert.match(toCustomer[0], /^Hello! I am Guido, the Georgia Trips virtual assistant\.\n\nWe have a tour like this:[\s\S]*Price: 600 ₾, 4x4 jeep \(up to 3 people\)[\s\S]*\/en\/tours\/[\s\S]*Does this tour suit you\?$/);
  answers = [reply({ language: "English", reply: "Yes, it is a private tour for your group only.", people: 2, tourTitles: [SNOW] })];
  await customer("Is it private?");
  assert.equal(toCustomer[1], "Yes, it is a private tour for your group only.");
});

test("transfers and complaints get no tour", async () => {
  answers = [reply({ language: "English", tripKind: "other", handoff: true, reply: "I am sorry to hear that. Our team will answer you shortly.", tourTitles: [] })];
  await customer("Our Goderdzi tour yesterday was terrible, I want a refund");
  assert.doesNotMatch(toCustomer[0], /We have a tour/);
});

test("which tours fit the words", async () => {
  const all = await tourCatalog();
  const ids = (text, wish) => matchTours(all, text, { month: 12, ...wish }).map((t) => t.id);
  assert.equal(ids("გოდერძის ტური ჯიპით", { vehicle: "jeep" })[0], "from-batumi-goderdzi-pass-and-mountain-adjara-4x4-jeep-tour");
  assert.equal(ids("Vardzia tour")[0], "vardzia-rabati-khertvisi-over-the-goderdzi-pass");
  assert.equal(ids("тур на Гомис-Мта")[0], "gomis-mta-evening-above-the-sea-of-clouds");
  assert.deepEqual(ids("good evening, family tour in Georgia from Batumi"), []);
  assert.deepEqual(ids("ყაზბეგი და თბილისი"), []);
  assert.deepEqual(toursNamed(all, ["Goderdzi Snow Tour"]).length, 1);
  assert.deepEqual(toursNamed(all, ["Kazbegi and Gergeti Trinity"]), []);
});

test("Georgian: known mistakes are corrected, bare questions go in our own words", () => {
  assert.equal(polish(BAD), "რამდენი ადამიანი იქნებით და რომელი მანქანა გირჩევნიათ?");
  assert.equal(polish("გამარჯობათ! გთხოვთ მოგვწეროთ თარიღი."), "გამარჯობა! გთხოვთ, მოგვწეროთ თარიღი.");
  assert.equal(badGeorgian("რომელი დღე გინდა?"), true);
  assert.equal(badGeorgian("რამდენი ადამიანი იქნებით და რომელი მანქანა გირჩევნიათ?"), false);
  assert.deepEqual(onlyAsks("გმადლობთ! " + BAD), ["people", "car"]);
  assert.equal(onlyAsks("სედანის ფასია 50 ₾. რამდენი ადამიანი იქნებით?"), null);
  assert.equal(onlyAsks("რომელი ტური გაინტერესებთ?"), null);
  const now = Date.now();
  const people = (text, answers) => tripFacts([{ text, timestamp: now, answers }], now).people;
  assert.equal(people("3 ჯიპი ვრანგლერი", ["people"]), 3);
  assert.equal(people("ხვალ, 3", ["date", "people"]), 3);
  assert.equal(people("28", ["date", "people"]), 0);
  assert.equal(people("3 დღით", ["people"]), 0);
});
