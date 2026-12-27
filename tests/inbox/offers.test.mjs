// The inbox assistant end to end, with the model, the database and Meta
// replaced by stubs. Replays the chat of 2026-12-22 in which an English
// customer was sent "{PRICE}", then a Georgian text after a 🙏 reaction, and
// waited more than 15 minutes for a price that is in the price list.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

process.env.AGENT_PILOT = "0";
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const MANAGER = "995599000000";
const CUSTOMER = "447700900000";

let messages, config, conversation, sent, forwards, answers, modelCalls, clock;
// Set: every model fails with these attempts.
let down = null;
// The manager's own chat with us.
let managerChat = [];
beforeEach(() => {
  managerChat = [];
  down = null;
  messages = [];
  config = { ai: { mode: "auto", forward: { enabled: true, phone: MANAGER, name: "M" } } };
  conversation = { channel: "whatsapp", id: CUSTOMER, profileName: "A", aiHandledAt: 0 };
  sent = [];
  forwards = [];
  answers = [];
  modelCalls = [];
  clock = Date.now() - 60 * 60 * 1000;
});

const store = {
  claimAiTurn: async (_c, _id, t) => (conversation.aiHandledAt >= t ? false : ((conversation.aiHandledAt = t), true)),
  claimFollowUp: async () => false,
  claimLock: async () => true,
  releaseLock: async () => {},
  listAwaitingCustomer: async () => [],
  listContacts: async () => ({}),
  listConversations: async () => [],
  countTeamMessagesAfter: async () => 0,
  getConfig: async (k) => config[k] || null,
  setConfig: async (k, v, { replace } = {}) => void (config[k] = replace ? v : { ...config[k], ...v }),
  setConfigEntry: async (k, f, id, v) => void (config[k] = { ...config[k], [f]: { ...config[k]?.[f], [id]: v } }),
  getConversation: async (_c, id) => (id === CUSTOMER ? conversation : { id, lastIncomingAt: Date.now() }),
  listMessages: async (_c, id, n) => (id === CUSTOMER ? messages : managerChat).slice(-n),
  listMessagesBetween: async () => [],
  listTeamMessagesAfter: async () => [],
  listTeamReplies: async () => [],
  markRequestForwarded: async (_c, _id, s) => void Object.assign(conversation, { requestForwardedAt: Date.now(), requestSummary: s }),
  noteAiModel: async () => {}, setAiDraft: async () => {},
  setRequestDraft: async () => {},
  teamMessageTimeFromEnd: async () => 0,
};
mock.module(at("server/inboxStore.js"), { exports: store });
mock.module(at("server/whatsapp.js"), {
  exports: {
    digits: (s) => String(s || "").replace(/\D/g, ""),
    createTemplate: async () => {},
    getTemplate: async () => null,
    downloadMedia: async () => null,
    sendPhoto: async () => ({}),
    sendTemplate: async () => ({ id: "t" }),
    sendText: async ({ to, text }) => {
      if (to === MANAGER) forwards.push(text);
      else {
        sent.push(text);
        messages.push({ direction: "out", source: "ai", type: "text", text, timestamp: ++clock });
      }
      return { id: `m${clock}` };
    },
  },
});
mock.module(at("server/messenger.js"), { exports: { sendText: async () => {}, sendPhoto: async () => {} } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async () => {} } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "- Tour \"Gonio Tour\": group ₾60 per person" } });
// Only chatBookings.js reads the tours and stores bookings (chat-bookings.test.mjs).
mock.module(at("server/cachedData.js"), { exports: { getCachedTours: async () => [], getCachedPlaces: async () => [] } });
mock.module(at("server/chatBookings.js"), { exports: { bookFromChat: async () => "exists", readChatBooking: async () => ({}), savedFromChat: async () => [], confirmationWaits: async () => null, finalWord: () => false, mayConfirm: () => false } });
mock.module(at("server/siteBrief.js"), {
  exports: { buildSiteBrief: async () => "- [Gonio Tour](https://x/en/tours/gonio): group ₾60 per person; private, price per vehicle: sedan ₾250, Sprinter minibus ₾600. Stops: Gonio" },
});
mock.module(at("ai/json.ts"), {
  exports: {
    aiReady: () => true,
    allModels: () => ["a", "b"].map((model) => ({ provider: "gemini", model })),
    keyEndings: () => ({ gemini: ["1111", "2222"] }),
    generateJson: async (req) => {
      modelCalls.push(req);
      if (down) throw Object.assign(new Error("all providers failed"), { attempts: down });
      const json = answers.length > 1 ? answers.shift() : answers[0];
      return { json, model: "stub", provider: "stub", attempts: [] };
    },
  },
});
const realTimeout = globalThis.setTimeout;
const { answerNewMessages, answerPending, getAiSettings } = await import("../../app/lib/server/inboxAi.js");
const { messageText } = await import("../../app/lib/server/whatsapp.js").catch(() => ({}));
void messageText;

async function customer(text, type = "text") {
  messages.push({ direction: "in", source: "customer", type, text, timestamp: ++clock });
  globalThis.setTimeout = (fn) => realTimeout(fn, 0);
  try {
    await answerNewMessages([{ channel: "whatsapp", id: CUSTOMER }]);
  } finally {
    globalThis.setTimeout = realTimeout;
  }
}

const QUESTION =
  "Hi, what’s the total price for a private minibus for 12 passengers with luggage from Tbilisi Airport to Gudauri Lodge on Sunday, 7 February 2027 at 15:00?\n Thanks";
const transfer = (patch = {}) => ({
  language: "English",
  reply: "For 12 passengers in a Sprinter minibus from Tbilisi Airport to Gudauri on 7 February 2027, the price is {PRICE}. Does that suit you? 🚐",
  handoff: false,
  requestReady: true,
  requestSummary: "თარიღი: 7 თებერვალი; ხალხი: 12; მარშრუტი: თბილისის აეროპორტი - გუდაური",
  tripKind: "transfer",
  tripDate: "2027-02-07",
  people: 12,
  vehicle: "sprinter",
  from: "Tbilisi Airport",
  to: "Gudauri",
  oneWay: true,
  offerItems: [{ label: "სპრინტერი", unitPrice: 700, qty: 1 }],
  offerText: "For 12 passengers in a Sprinter from Tbilisi Airport to Gudauri the price is {PRICE}. Does that suit you?",
  ...patch,
});

test("the real chat: the price goes out at once, in English, once", async () => {
  answers = [transfer()];
  await customer(QUESTION);
  assert.deepEqual(sent, ["Hello! I am Guido, the Georgia Trips virtual assistant. For 12 passengers in a Sprinter from Tbilisi Airport to Gudauri the price is 700 ₾. Does that suit you?"]);
  assert.equal(modelCalls.length, 1);
  assert.equal(config.manager_requests.items[0].offer.status, "sent");
  // The manager hears of it only once the customer has answered the price.
  assert.equal(forwards.length, 0);
  assert.equal(config.manager_requests.items[0].toManager, false);

  // 🙏: nothing is sent, no model is asked.
  await customer("🙏 რეაქცია", "reaction");
  assert.equal(sent.length, 1);
  assert.equal(modelCalls.length, 1);

  // "Price?" again: the number, still in English.
  answers = [transfer({ requestReady: false, reply: "The price is {PRICE}." })];
  await customer("Price?");
  assert.equal(sent.length, 2);
  assert.match(sent[1], /700 ₾/);
  assert.doesNotMatch(sent.join(), /[{}\u10A0-\u10FF]/);

  // "Yes": one short message to the manager, with everything in it.
  answers = [transfer({ requestReady: false, reply: "Great!", requestSummary: "" })];
  await customer("Yes, please");
  assert.equal(sent[2], "Thank you! I have passed your details to our manager, the price is 700 ₾. We will also send you a photo of the car soon 🚗");
  assert.equal(forwards.length, 1);
  assert.match(forwards[0], /^🚘 მოთხოვნა ტრანსფერზე – თბილისის აეროპორტი → გუდაური\n👤 .+ · WhatsApp\n📅 7 თებერვალი 2027 · 🕒 .+\n👥 12 · 🚗 .+\n💬 თანახმაა\n💰 700 ₾ · კლიენტმა ფასი იცის\n✅ /);
  assert.doesNotMatch(forwards[0], /გამარჯობა|447700900000/);
  assert.match(forwards[0], /📷 რომელი მანქანის ფოტო გავუგზავნო/);
  // Nothing new, nothing sent again.
  answers = [transfer({ reply: "You are welcome!", requestReady: true })];
  await customer("ok great");
  assert.equal(forwards.length, 1);
});

test("the chat of 27 December: six people get a minivan, never the 19-seat Sprinter", async () => {
  // The model picks the Sprinter with its price, as it did then.
  answers = [transfer({
    people: 6, from: "Tbilisi", requestSummary: "თარიღი: 7 თებერვალი; ხალხი: 6; ბარგი: 6 ჩემოდანი; მარშრუტი: თბილისი - გუდაური; მანქანა: სპრინტერი",
    offerItems: [{ label: "სპრინტერი", unitPrice: 800, qty: 1 }], offerText: "A Sprinter for 6 people is {PRICE}. Does that suit you?",
  })];
  await customer("Hi! Transfer from Tbilisi to Gudauri on 7 February 2027 at 15:00, we are 6 people with luggage");
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Tbilisi → Gudauri, minivan: \d+ ₾\. Does that suit you\?/);
  assert.doesNotMatch(sent[0], /sprinter|800/i);
  assert.equal(forwards.length, 0);
  assert.equal(config.manager_requests.items[0].facts.vehicle, "minivan");
  // Too expensive: said to the manager once, with no promise to the customer.
  answers = [transfer({ people: 6, from: "Tbilisi", requestReady: false, reply: "I see." })];
  await customer("too expensive");
  assert.match(sent[1], /whether we can offer a better price/);
  assert.equal(forwards.length, 1);
  assert.match(forwards[0], /👥 6 · 🧳 6 ჩემოდანი · 🚗 მინივენი\n💬 ძვირია/);
  assert.doesNotMatch(forwards[0], /სპრინტერ/);
});

test("a Sprinter in the reply itself is written again; six who ask for a minibus get it", async () => {
  const say = (reply) => transfer({ people: 6, from: "Tbilisi", requestReady: false, offerItems: [], offerText: "", reply });
  answers = [say("A Sprinter from Tbilisi to Gudauri is 800 ₾."), say("A Sprinter is 800 ₾.")];
  await customer("How much is a transfer from Tbilisi to Gudauri for 6 people?");
  assert.match(modelCalls[1].system, /offers a Sprinter to 6 people/);
  assert.match(sent[0], /minivan/i);
  assert.doesNotMatch(sent[0], /sprinter/i);
});

test("the manager is switched off: nothing goes to them, the owner's rules stay", async () => {
  config.ai.forward.enabled = false;
  answers = [transfer()];
  await customer(QUESTION);
  answers = [transfer({ reply: "Great!" })];
  await customer("Yes");
  assert.equal(forwards.length, 0);
  assert.doesNotMatch(sent[1], /manager|photo/i);
  assert.match(sent[1], /700 ₾/);
  assert.match(modelCalls[0].system, /manager is not taking requests now/);
});

test("a Georgian offer text for an English customer is replaced", async () => {
  answers = [transfer({ language: "Georgian", reply: "გმადლობთ!", offerText: "სპრინტერის ფასია {PRICE}. გწყობთ?" })];
  await customer(QUESTION);
  assert.deepEqual(sent, ["Hello! I am Guido, the Georgia Trips virtual assistant. Tbilisi Airport → Gudauri, Sprinter minibus: 700 ₾. Does that suit you? 🚗"]);
});

test("a photo's Georgian label does not change the language", async () => {
  answers = [transfer()];
  messages.push({ direction: "in", type: "text", text: QUESTION, timestamp: ++clock });
  await customer("📷 ფოტო", "image");
  assert.match(sent[0], /For 12 passengers.*700 ₾/);
});

test("the price list decides: a wrong number from the model is corrected", async () => {
  answers = [transfer({ offerItems: [{ label: "x", unitPrice: 550, qty: 1 }] })];
  await customer(QUESTION);
  assert.match(sent[0], /700 ₾/);
});

test("a car too small for the group is never offered: the one that seats them is", async () => {
  answers = [transfer({ vehicle: "sedan", reply: "Thank you, we will write soon.", offerItems: [{ label: "x", unitPrice: 250, qty: 1 }] })];
  await customer(QUESTION);
  assert.match(sent.join(), /Sprinter minibus: 700 ₾/);
  assert.doesNotMatch(sent.join(), /250|sedan/i);
});

test("a return trip waits for the manager; more messages do not restart the wait", async () => {
  answers = [transfer({ oneWay: false })];
  await customer(QUESTION);
  assert.doesNotMatch(sent.join(), /[{}₾]|15/);
  assert.match(sent[0], /Guido, the Georgia Trips virtual assistant\. Thank you!/);
  const offer = config.manager_requests.items[0].offer;
  assert.equal(offer.status, "waiting");
  offer.dueAt -= 5 * 60 * 1000;
  const due = offer.dueAt;
  answers = [transfer({ oneWay: false, requestSummary: "სხვა დეტალი" })];
  await customer("We land at 14:00");
  assert.equal(config.manager_requests.items[0].offer.dueAt, due);
});

test("{PRICE} with no price to put there never reaches the customer", async () => {
  // Shatili: the owner never lets the assistant price it.
  answers = [transfer({ requestReady: false, to: "Shatili", offerItems: [], offerText: "" })];
  await customer(QUESTION.replace("Gudauri Lodge", "Shatili"));
  assert.equal(modelCalls.length, 2);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0], /[{}]/);
});

test("the manager's own price is never replaced by the list price", async () => {
  config.manager_requests = { items: [{ channel: "whatsapp", id: CUSTOMER, summary: "x", messageIds: [], at: Date.now(), offer: { total: 700, price: 650, status: "sent", by: "manager_price", items: [], text: "" } }] };
  answers = [transfer()];
  await customer("Hi, how much was the price?");
  assert.match(sent[0], /650 ₾/);
  assert.doesNotMatch(sent[0], /700/);
});

test("tours: the tour's own line in the brief decides", async () => {
  const tour = { tripKind: "tour", tourTitle: "Gonio Tour", vehicle: "", people: 4, offerText: "The tour is {PRICE} in total.", offerItems: [{ label: "x", unitPrice: 60, qty: 4 }] };
  answers = [transfer(tour)];
  await customer("Hi, Gonio tour for 4 people on 7 February 2027 from our hotel, what is the price?");
  assert.deepEqual(sent, ["Hello! I am Guido, the Georgia Trips virtual assistant. The tour is 240 ₾ in total."]);
});

test("one chat cannot use up the AI quota: after 60 answers a day a person takes over", async () => {
  const { createHash } = await import("node:crypto");
  const { countAndCheck, __resetLocalGuards } = await import("../../app/lib/server/distributedRateLimit.js");
  __resetLocalGuards();
  const key = createHash("sha256").update(`whatsapp:${CUSTOMER}`).digest("hex").slice(0, 32);
  for (let i = 0; i < 59; i++) await countAndCheck(`inbox:ai:${key}`, 60, 86400);
  answers = [transfer()];
  await customer(QUESTION);
  assert.equal(modelCalls.length, 1);
  await customer("And how much is a sedan to Kazbegi?");
  assert.equal(modelCalls.length, 1);
  assert.equal(sent.length, 1);
  __resetLocalGuards();
});

test("the short prompt goes along with the full one, with the chat's own data", async () => {
  config.ai.instructions = "Always mention free water.";
  answers = [transfer({ requestReady: false, reply: "Group tour to Gonio is ₾60 per person. How many people are you?", offerItems: [], offerText: "" })];
  await customer("How much is the Gonio tour?");
  const { system, compact } = modelCalls[0];
  assert.match(compact.system, /Gonio Tour": group ₾60/);
  assert.match(compact.system, /free water/);
  assert.match(compact.system, /this customer writes in English/);
  assert.ok(compact.system.length < system.length);
  assert.equal(compact.turns.at(-1).text, "How much is the Gonio tour?");
  assert.equal(sent.length, 1);
});

const spent = (index) => ({ index, ok: false, status: 429, daily: true, message: "Quota exceeded per day, limit: 20, model: a" });
const gonio = () => transfer({ requestReady: false, reply: "Group tour to Gonio is ₾60 per person. How many people are you?", offerItems: [], offerText: "" });

test("every model busy: a friendly text now, the real answer once a model works", async () => {
  down = [{ provider: "gemini", model: "a", ok: false, kind: "rate_limit", status: 429, message: "quota", keys: [spent(0)] }];
  await customer("How much is the Gonio tour?");
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Our team will reply/);
  assert.doesNotMatch(sent[0], /AI|limit|quota|error|unavailable/i);

  // Still down: nothing more is sent, the chat stays on the list.
  await answerPending();
  assert.equal(sent.length, 1);

  down = null;
  answers = [gonio()];
  await answerPending();
  assert.equal(sent.length, 2);
  assert.match(sent[1], /₾60/);
  // Answered once only.
  await answerPending();
  assert.equal(sent.length, 2);
});

test("every model busy: a chat the team answered itself is left alone", async () => {
  down = [];
  await customer("How much is the Gonio tour?");
  messages.push({ direction: "out", source: "phone", type: "text", text: "60 GEL", timestamp: Date.now() });
  down = null;
  answers = [gonio()];
  modelCalls = [];
  await answerPending();
  assert.equal(modelCalls.length, 0);
  assert.equal(sent.length, 1);
});

test("usage: a spent quota is one model on one account, not the whole account", async () => {
  down = [{ provider: "gemini", model: "a", ok: false, kind: "rate_limit", status: 429, message: "x", keys: [spent(0)] }];
  await customer("How much is the Gonio tour?");
  const { usage } = await getAiSettings();
  assert.deepEqual(usage.keys.map((k) => k.models.map((m) => m.spent)), [[true, false], [false, false]]);
  assert.equal(usage.keys[0].models[0].limit, 20);
  assert.equal(usage.keys[0].end, "1111");
});

// ── 2026-12-25: a price "to be checked" that was in the list, and three cars added up ──
const AIRPORT =
  "Hello, I will arrive at Batumi Airport on December 26 at 3:10 PM. Can you arrange a taxi to pick me up from the airport and take me to the Alliance Palace Hotel? Please let me know the price. Thank you.";
const airport = (patch = {}) =>
  transfer({
    reply: "We\u2019ll check the exact price for your airport transfer and get back to you shortly.",
    handoff: true, requestReady: false, people: 0, vehicle: "", tripDate: "2026-12-26",
    from: "Batumi Airport", to: "Alliance Palace Hotel", offerItems: [], offerText: "", ...patch,
  });

test("a price in the list is never 'to be checked': asked again, then written in code", async () => {
  answers = [airport()];
  await customer(AIRPORT);
  assert.equal(modelCalls.length, 2);
  assert.match(modelCalls[0].system, /Batumi Airport \(BUS\) \u2192 Batumi: listed price/);
  assert.match(modelCalls[1].system, /sedan 50 \u20be/);
  assert.match(modelCalls[1].compact.system, /sedan 50 \u20be/);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Batumi Airport \u2192 Batumi/);
  assert.match(sent[0], /sedan.*50 \u20be/);
  assert.match(sent[0], /How many people/);
});

test("the second draft with the price goes out as it is", async () => {
  answers = [airport(), airport({ handoff: false, reply: "A sedan to your hotel is 50 \u20be 🚗 How many people are you?" })];
  await customer(AIRPORT);
  assert.deepEqual(sent, ["Hello! I am Guido, the Georgia Trips virtual assistant. A sedan to your hotel is 50 \u20be 🚗 How many people are you?"]);
});

const threeCars = [
  { label: "სედანი", unitPrice: 50, qty: 1 },
  { label: "მინივენი", unitPrice: 70, qty: 1 },
  { label: "4x4 SUV", unitPrice: 120, qty: 1 },
];
test("three cars are a choice, never one sum; the chosen one is then offered", async () => {
  const ready = { requestReady: true, handoff: false, people: 3, vehicle: "sedan" };
  answers = [airport({ ...ready, offerItems: threeCars, offerText: "The price is {PRICE}." })];
  await customer(`${AIRPORT} We are 3, tell me sedan, jeep and minivan.`);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent.join() + forwards.join(), /240/);
  for (const n of [50, 70, 120]) assert.match(sent[0], new RegExp(`: ${n} \u20be`));
  assert.equal(forwards.length, 0);

  answers = [airport({ ...ready, vehicle: "minivan", requestSummary: "მინივენი", offerItems: [threeCars[1]], offerText: "The minivan is {PRICE}." })];
  await customer("Minivan please");
  assert.equal(forwards.length, 0);
  assert.equal(config.manager_requests.items[0].offer.total, 70);
  assert.equal(sent[1], "The minivan is 70 \u20be.");
});

test("the manager's question is answered, with the chat before it", async () => {
  config.manager_requests = { items: [{ channel: "whatsapp", id: CUSTOMER, summary: "ბათუმის აეროპორტი", messageIds: [], at: Date.now(), offer: { total: 50, price: 50, status: "sent", by: "approved", items: [threeCars[0]], text: "" } }] };
  const now = Date.now();
  managerChat = [
    { direction: "out", source: "ai", text: "✅ კლიენტს გავუგზავნე 50 ₾.", timestamp: now - 2000 },
    { direction: "in", text: "50 ლარი რისი ფასია?", timestamp: now - 1000 },
  ];
  const ask = async (answer) => {
    conversation.aiHandledAt = 0;
    answers = [{ relay: false, request: 1, reply: "", decision: "other", answer }];
    globalThis.setTimeout = (fn) => realTimeout(fn, 0);
    try {
      await answerNewMessages([{ channel: "whatsapp", id: MANAGER }]);
    } finally {
      globalThis.setTimeout = realTimeout;
    }
  };
  await ask("ეს სედანის ფასია: 50 ₾.");
  assert.deepEqual(forwards, ["ეს სედანის ფასია: 50 ₾."]);
  assert.match(modelCalls[0].turns[0].text, /გავუგზავნე 50/);
  assert.match(modelCalls[0].system, /made up of: სედანი 50/);
  assert.equal(modelCalls[0].prefer, "gemini");
  assert.equal(sent.length, 0);
  // An amount nobody stated is not sent.
  await ask("ეს 999 ₾-ის ფასია.");
  assert.equal(forwards.length, 1);
});

const { DEFAULT_RULES } = await import("../../app/lib/ai/ownerRules.ts");
const { quietNeeded } = await import("../../app/lib/server/inboxAi.js");
const plain = (reply) => ({ reply, language: "English", tripKind: "none", requestReady: false, handoff: false, offerItems: [], people: 0 });

test("speed: every rule of the four parts is still in the request, and its beginning is the same for all customers", async () => {
  answers = [plain("Sure, which day suits you?")];
  await customer("Do you have a tour to Gonio?");
  await customer("Is lunch included in it?");
  const [a, b] = modelCalls.map((c) => c.system);
  for (const line of Object.values(DEFAULT_RULES).flatMap((t) => t.split("\n"))) {
    assert.ok(a.includes(line), line);
    assert.ok(modelCalls[0].compact.system.includes(line), `short: ${line}`);
  }
  assert.match(a, /Now it is \w+/);
  // Rules, prices and the owner's rules come before anything that changes.
  const same = a.split("").findIndex((ch, i) => ch !== b[i]);
  assert.ok(same === -1 || same > a.indexOf(DEFAULT_RULES.manager.split("\n").at(-1)), `differs at ${same}`);
});

test("speed: a message that comes while the answer is written stops that answer", async () => {
  answers = [plain("Which day suits you?")];
  const before = modelCalls.length;
  Object.defineProperty(answers, 0, { get() { if (modelCalls.length === before + 1) messages.push({ direction: "in", source: "customer", type: "text", text: "For 4 people", timestamp: ++clock }); return plain("Which day suits you?"); } });
  await customer("Do you have a tour to Gonio?");
  assert.deepEqual(sent, []);
});

test("speed: a whole question waits least, an unfinished one most", () => {
  const [whole, open, burst, hello, half] = [quietNeeded("How much is it to Gudauri?"), quietNeeded("6 people with luggage"), quietNeeded("for tomorrow", true), quietNeeded("Hello"), quietNeeded("We want to")];
  assert.ok(whole < open && open < burst && burst < hello && hello < half);
  assert.ok(whole >= 2500 && half <= 10000);
});
