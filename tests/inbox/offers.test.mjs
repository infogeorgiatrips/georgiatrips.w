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
beforeEach(() => {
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
  countTeamMessagesAfter: async () => 0,
  getConfig: async (k) => config[k] || null,
  setConfig: async (k, v, { replace } = {}) => void (config[k] = replace ? v : { ...config[k], ...v }),
  setConfigEntry: async (k, f, id, v) => void (config[k] = { ...config[k], [f]: { ...config[k]?.[f], [id]: v } }),
  getConversation: async (_c, id) => (id === CUSTOMER ? conversation : { id, lastIncomingAt: Date.now() }),
  listMessages: async (_c, id, n) => (id === CUSTOMER ? messages.slice(-n) : []),
  listMessagesBetween: async () => [],
  listTeamMessagesAfter: async () => [],
  listTeamReplies: async () => [],
  markRequestForwarded: async (_c, _id, s) => void Object.assign(conversation, { requestForwardedAt: Date.now(), requestSummary: s }),
  setAiDraft: async () => {},
  setRequestDraft: async () => {},
  teamMessageTimeFromEnd: async () => 0,
};
mock.module(at("server/inboxStore.js"), { exports: store });
mock.module(at("server/whatsapp.js"), {
  exports: {
    digits: (s) => String(s || "").replace(/\D/g, ""),
    createTemplate: async () => {},
    getTemplate: async () => null,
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
mock.module(at("server/messenger.js"), { exports: { sendText: async () => {} } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async () => {} } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "- Tour \"Gonio Tour\": group ₾60 per person" } });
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
  "Hi, what’s the total price for a private minibus for 12 passengers with luggage from Tbilisi Airport to Gudauri Lodge on Sunday, 7 February 2027?\n Thanks";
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
  assert.deepEqual(sent, ["For 12 passengers in a Sprinter from Tbilisi Airport to Gudauri the price is 700 ₾. Does that suit you?"]);
  assert.equal(modelCalls.length, 1);
  assert.equal(config.manager_requests.items[0].offer.status, "sent");
  assert.match(forwards[0], /700 ₾/);
  assert.doesNotMatch(forwards[0], /15 წუთში/);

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
});

test("a Georgian offer text for an English customer is replaced", async () => {
  answers = [transfer({ language: "Georgian", reply: "გმადლობთ!", offerText: "სპრინტერის ფასია {PRICE}. გწყობთ?" })];
  await customer(QUESTION);
  assert.deepEqual(sent, ["For your request, the total price is 700 ₾. Does that suit you?"]);
});

test("a photo's Georgian label does not change the language", async () => {
  answers = [transfer()];
  messages.push({ direction: "in", type: "text", text: QUESTION, timestamp: ++clock });
  await customer("📷 ფოტო", "image");
  assert.match(sent[0], /^For 12 passengers.*700 ₾/);
});

test("the price list decides: a wrong number from the model is corrected", async () => {
  answers = [transfer({ offerItems: [{ label: "x", unitPrice: 550, qty: 1 }] })];
  await customer(QUESTION);
  assert.match(sent[0], /700 ₾/);
});

test("a car too small for the group is never offered", async () => {
  answers = [transfer({ vehicle: "sedan", reply: "Thank you, we will write soon.", offerItems: [{ label: "x", unitPrice: 250, qty: 1 }] })];
  await customer(QUESTION);
  assert.doesNotMatch(sent.join(), /₾/);
  assert.equal(config.manager_requests.items[0].offer, undefined);
});

test("a return trip waits for the manager; more messages do not restart the wait", async () => {
  answers = [transfer({ oneWay: false })];
  await customer(QUESTION);
  assert.doesNotMatch(sent.join(), /[{}₾]|15/);
  assert.match(sent[0], /^Thank you!/);
  const offer = config.manager_requests.items[0].offer;
  assert.equal(offer.status, "waiting");
  offer.dueAt -= 5 * 60 * 1000;
  const due = offer.dueAt;
  answers = [transfer({ oneWay: false, requestSummary: "სხვა დეტალი" })];
  await customer("We land at 14:00");
  assert.equal(config.manager_requests.items[0].offer.dueAt, due);
});

test("{PRICE} with no price to put there never reaches the customer", async () => {
  answers = [transfer({ requestReady: false, offerItems: [], offerText: "" })];
  await customer(QUESTION);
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
  assert.deepEqual(sent, ["The tour is 240 ₾ in total."]);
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
