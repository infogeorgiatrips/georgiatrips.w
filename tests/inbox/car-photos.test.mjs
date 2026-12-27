// Photos of the cars: the customer asks, the manager picks the car, only that
// car's photos go out, and the customer hears nothing of the question. Also a
// photo the manager sends to be passed on. Model, database and Meta are stubs.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";

process.env.AGENT_PILOT = "0";
process.env.WHATSAPP_APP_SECRET = "secret";
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const MANAGER = "995599000000";
const ANNA = "447700900000";
const JOHN = "447700900111";

let config, chats, texts, photos, pagePhotos, answers, modelCalls, clock, photoError;
beforeEach(() => {
  config = { ai: { mode: "auto", forward: { enabled: true, phone: MANAGER, name: "M" } } };
  chats = {
    [ANNA]: { channel: "whatsapp", id: ANNA, profileName: "Anna Smith", messages: [], aiHandledAt: 0 },
    [JOHN]: { channel: "whatsapp", id: JOHN, profileName: "John", messages: [], aiHandledAt: 0 },
    77: { channel: "messenger", id: "77", profileName: "Мария", messages: [], aiHandledAt: 0 },
    [MANAGER]: { channel: "whatsapp", id: MANAGER, profileName: "M", messages: [], aiHandledAt: 0, lastIncomingAt: Date.now() },
  };
  texts = [];
  photos = [];
  pagePhotos = [];
  answers = [];
  modelCalls = [];
  photoError = null;
  clock = Date.now() - 60 * 1000;
});
const chat = (id) => chats[id];
const out = (id, record) => {
  const m = { id: `out${++clock}`, direction: "out", source: "ai", timestamp: clock, ...record };
  chat(id).messages.push(m);
  return m;
};
mock.module(at("server/inboxStore.js"), {
  exports: {
    claimAiTurn: async (_c, id, t) => (chat(id).aiHandledAt >= t ? false : ((chat(id).aiHandledAt = t), true)),
    claimFollowUp: async () => false,
    claimLock: async () => true,
    releaseLock: async () => {},
    listAwaitingCustomer: async () => [],
    listContacts: async () => ({}),
    listConversations: async () => Object.values(chats),
    countTeamMessagesAfter: async () => 0,
    getConfig: async (k) => config[k] || null,
    setConfig: async (k, v, { replace } = {}) => void (config[k] = JSON.parse(JSON.stringify(replace ? v : { ...config[k], ...v }))),
    setConfigEntry: async () => {},
    getConversation: async (_c, id) => chat(id) || null,
    listMessages: async (_c, id, n) => chat(id).messages.slice(-n),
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
    createTemplate: async () => {},
    getTemplate: async () => null,
    sendTemplate: async () => ({ id: "t" }),
    downloadMedia: async (id) => new File([id], "photo.jpg", { type: "image/jpeg" }),
    sendText: async ({ to, text }) => {
      texts.push({ to, text });
      return out(to, { type: "text", text });
    },
    sendPhoto: async ({ to, file, caption }) => {
      if (photoError) throw new Error(photoError);
      photos.push({ to, file: await file.text(), caption });
      return out(to, { type: "image", text: "📷 ფოტო" });
    },
  },
});
mock.module(at("server/messenger.js"), { exports: { sendText: async () => {}, sendPhoto: async (p) => void pagePhotos.push(p) } });
mock.module(at("server/gmailApi.js"), { exports: { sendEmail: async () => {} } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async () => {} } });
mock.module(at("server/aiExamples.js"), { exports: { approvedExamples: async () => [] } });
mock.module(at("ai/knowledge.ts"), { exports: { publishedKnowledgeText: async () => "", compactKnowledge: async () => () => "" } });
// Only chatBookings.js reads the tours and stores bookings (chat-bookings.test.mjs).
mock.module(at("server/cachedData.js"), { exports: { getCachedTours: async () => [], getCachedPlaces: async () => [] } });
mock.module(at("server/chatBookings.js"), { exports: { bookFromChat: async () => "exists", readChatBooking: async () => ({}), savedFromChat: async () => [], confirmationWaits: async () => null, finalWord: () => false, mayConfirm: () => false } });
mock.module(at("server/siteBrief.js"), { exports: { buildSiteBrief: async () => "brief" } });
mock.module(at("ai/json.ts"), {
  exports: {
    aiReady: () => true,
    allModels: () => [],
    keyEndings: () => ({}),
    generateJson: async (req) => {
      modelCalls.push(req);
      if (!answers.length) throw Object.assign(new Error("busy"), { attempts: [] });
      return { json: answers.shift(), model: "stub", provider: "stub", attempts: [] };
    },
  },
});
globalThis.fetch = async (url) => new Response(new URL(url).pathname);
const realTimeout = globalThis.setTimeout;
const { answerNewMessages } = await import("../../app/lib/server/inboxAi.js");
const { CARS, carLabel, matchCars, namedChats, pickCars, signedMediaUrl, validMediaUrl } = await import("../../app/lib/server/carPhotos.js");

async function write(id, ...incoming) {
  for (const m of incoming) chat(id).messages.push({ id: `in${++clock}`, direction: "in", source: "customer", type: "text", timestamp: clock, ...(typeof m === "string" ? { text: m } : m) });
  globalThis.setTimeout = (fn) => realTimeout(fn, 0);
  try {
    await answerNewMessages([{ channel: chat(id).channel, id }]);
  } finally {
    globalThis.setTimeout = realTimeout;
  }
}
const photo = (mediaId, extra = {}) => ({ type: "image", text: "📷 ფოტო", mediaId, ...extra });
const wants = (patch = {}) => ({ language: "English", reply: "Sure! We will send you photos of the sedan shortly.", handoff: false, requestReady: false, carPhotos: true, vehicle: "sedan", from: "Batumi", to: "Batumi Airport", ...patch });
const says = (patch) => ({ photos: "none", cars: [], relay: false, request: 1, reply: "", decision: "other", ...patch });
const toManager = () => texts.filter((t) => t.to === MANAGER).map((t) => t.text);
const toCustomers = () => texts.filter((t) => t.to !== MANAGER);
const plates = (to) => [...new Set(photos.filter((p) => !to || p.to === to).map((p) => p.file.split("/")[2]))];
const captions = () => photos.filter((p) => p.to === MANAGER && p.caption).map((p) => p.caption);
const askedFor = async (id, patch) => {
  answers = [wants(patch)];
  await write(id, "Can you send me a photo of the car please?");
};

test("every photo in the list exists", async () => {
  for (const c of CARS) for (let i = 1; i <= c.photos; i++) await access(new URL(`../../public/car-photos/${c.plate.toLowerCase()}/${i}.jpg`, import.meta.url));
});

test("a sedan: the manager gets each car on its own line, the customer nothing of it", async () => {
  await askedFor(ANNA);
  assert.equal(toManager().length, 1);
  assert.match(toManager()[0], /\n1\. NK-019-SH Ford Fusion ნიკუშასი\n2\. GT-999-RP Toyota Camry \(შენი\)$/);
  assert.match(toManager()[0], /Batumi → Batumi Airport/);
  assert.doesNotMatch(toManager()[0], /Anna|4477/);
  assert.equal(photos.length, 0);
  assert.deepEqual(toCustomers().map((t) => t.text), ["Hello! I am Guido, the Georgia Trips virtual assistant. Sure! We will send you photos of the sedan shortly."]);

  modelCalls = [];
  await write(MANAGER, "ნიკუშასი");
  assert.deepEqual(plates(), ["nk-019-sh"]);
  assert.equal(photos.length, 4);
  assert.ok(photos.every((p) => p.to === ANNA && !p.caption));
  assert.equal(modelCalls.length, 0);
  assert.match(toManager()[1], /✅/);
  assert.equal(toCustomers().length, 1);
});

test("one car of a type: still asked, sent on კი", async () => {
  await askedFor(ANNA, { vehicle: "jeep" });
  assert.match(toManager()[0], /GL-017-SH Jeep Wrangler \(შენი\)$/);
  assert.equal(photos.length, 0);
  await write(MANAGER, "კი");
  assert.deepEqual(plates(), ["gl-017-sh"]);
});

test("asked again while waiting: the manager is not asked twice", async () => {
  await askedFor(ANNA);
  await askedFor(ANNA);
  assert.equal(toManager().length, 1);
});

test("a reply that names the manager, or misses the request, is replaced", async () => {
  await askedFor(ANNA, { reply: "I will ask the manager which car it is." });
  await askedFor(JOHN, { carPhotos: false, reply: "Sorry, we have no photos." });
  assert.deepEqual(toCustomers().map((t) => t.text), Array(2).fill("Hello! I am Guido, the Georgia Trips virtual assistant. Of course! We will send you photos of the car shortly."));
  assert.equal(toManager().length, 2);
});

test("another car: the photos the manager then sends go straight on", async () => {
  await askedFor(ANNA, { vehicle: "jeep" });
  answers = [says({ photos: "other_car" })];
  await write(MANAGER, "სხვას ვნახავ");
  assert.equal(photos.length, 0);
  await write(MANAGER, photo("501"), photo("502"));
  assert.deepEqual(photos.map((p) => [p.to, p.file]), [[ANNA, "501"], [ANNA, "502"]]);
  // One more a moment later belongs to the same customer; none goes twice.
  await write(MANAGER, photo("503"));
  assert.deepEqual(photos.map((p) => p.file), ["501", "502", "503"]);
});

test("two customers wait: a bare answer is never guessed", async () => {
  await askedFor(ANNA);
  await askedFor(JOHN);
  answers = [says({ photos: "car", cars: ["GT-999-RP"], request: 0 })];
  await write(MANAGER, "2");
  assert.equal(photos.length, 0);
  assert.match(toManager().at(-1), /რომელ კლიენტს/);
  // A reply to one of the questions settles it.
  const first = chat(MANAGER).messages.find((m) => m.direction === "out");
  await write(MANAGER, { text: "2", replyTo: first.id });
  assert.deepEqual([plates(), photos[0].to], [["gt-999-rp"], ANNA]);
});

test("the manager's own request: his jeep at once, of two sedans he sees both and picks", async () => {
  await askedFor(ANNA);
  answers = [says({ photos: "car", cars: ["GL-017-SH"] })];
  await write(MANAGER, "გაუგზავნე ამ კლიენტს ჩემი ჯიპის ფოტოები გთხოვ");
  assert.deepEqual(plates(), ["gl-017-sh"]);
  photos = [];
  // The model picks one of two sedans by itself: not accepted.
  answers = [says({ photos: "car", cars: ["GT-999-RP"], request: 0 })];
  await write(MANAGER, "Anna-ს გაუგზავნე სედანის ფოტოები");
  assert.deepEqual([plates(ANNA), plates(MANAGER)], [[], ["nk-019-sh", "gt-999-rp"]]);
  assert.match(toManager().at(-1), /1\. NK-019-SH.*\n2\. GT-999-RP/);
  await write(MANAGER, "2");
  assert.deepEqual(plates(ANNA), ["gt-999-rp"]);
});

test("the manager asks for a car's photos: they go to him at once, without a word or a model", async () => {
  for (const [words, expected] of [
    ["ჩემი ჯიპის ფოტოები გამომიგზავნე", ["gl-017-sh"]],
    ["ნიკუშას მანქანის ფოტოები", ["nk-019-sh"]],
    ["ვიტოს სურათები მინდა", ["gl-700-sh"]],
    ["სედანის ფოტოები ჩამიგდე რა", ["nk-019-sh", "gt-999-rp"]],
    ["send me photos of the sprinter", ["gt-888-rp"]],
    ["gamomigzavne camry", ["gt-999-rp"]],
  ]) {
    photos = [];
    await write(MANAGER, words);
    assert.deepEqual(plates(MANAGER), expected, words);
    assert.equal(captions().length, expected.length, words);
  }
  photos = [];
  await write(MANAGER, "მანქანების ფოტოები გამომიგზავნე");
  assert.equal(plates(MANAGER).length, CARS.length);
  assert.equal(photos.length, 3 * CARS.length);
  assert.deepEqual([texts, modelCalls], [[], []]);
});

test("photos for himself while a customer waits: the customer gets none, the question stays open", async () => {
  await askedFor(ANNA);
  await askedFor(JOHN);
  const before = texts.length;
  await write(MANAGER, "ჯერ მე გამომიგზავნე ქემრის ფოტოები");
  assert.deepEqual([plates(MANAGER), plates(ANNA), plates(JOHN)], [["gt-999-rp"], [], []]);
  assert.equal(texts.length, before);
  const first = chat(MANAGER).messages.find((m) => m.direction === "out");
  await write(MANAGER, { text: "ნიკუშასი", replyTo: first.id });
  assert.deepEqual(plates(ANNA), ["nk-019-sh"]);
});

test("for a customer, but which one is unknown: no question, the photos come to him; a name sends them on", async () => {
  await askedFor(ANNA);
  await askedFor(JOHN);
  answers = [says({ photos: "car", cars: ["GL-017-SH"], request: 0 })];
  await write(MANAGER, "გაუგზავნე კლიენტს ჩემი ჯიპის ფოტოები");
  assert.deepEqual([plates(MANAGER), plates(ANNA), plates(JOHN)], [["gl-017-sh"], [], []]);
  assert.match(toManager().at(-1), /კლიენტთან არ წასულა/);
  assert.doesNotMatch(toManager().at(-1), /[?]|რომელ/);
  await write(MANAGER, "ანას");
  assert.deepEqual([plates(ANNA), plates(JOHN)], [["gl-017-sh"], []]);
});

test("words about photos that ask for none are left to the model", async () => {
  for (const words of ["ჯიპის ფოტოები უკვე გავუგზავნე", "ჯიპის ფოტოები არ მინდა"]) {
    answers = [says({ request: 0 })];
    await write(MANAGER, words);
  }
  assert.deepEqual([photos, texts, modelCalls.length], [[], [], 2]);
});

test("photos to the manager that fail are told to him", async () => {
  photoError = "შეცდომა 131000";
  await write(MANAGER, "ჯიპის ფოტოები გამომიგზავნე");
  assert.match(toManager()[0], /⚠️.*131000/);
});

test("a photo with an instruction is passed on, by name or number", async () => {
  answers = [says({ photos: "attached", request: 0 })];
  await write(MANAGER, photo("601", { text: "📷 ფოტო · ეს ფოტო გაუგზავნე ანას" }));
  assert.deepEqual(photos.map((p) => [p.to, p.file]), [[ANNA, "601"]]);
  answers = [says({ photos: "attached", request: 0 })];
  await write(MANAGER, photo("602", { text: `📷 ფოტო · გაუგზავნე +${JOHN}` }));
  assert.deepEqual([photos[1].to, photos[1].file], [JOHN, "602"]);
  answers = [says({ photos: "attached", request: 0 })];
  await write(MANAGER, photo("603", { text: "📷 ფოტო · ეს მარიას გაუგზავნე" }));
  assert.equal(pagePhotos[0].to, "77");
  const url = new URL(pagePhotos[0].url);
  assert.equal(validMediaUrl(Object.fromEntries(url.searchParams)), true);
});

test("a photo alone: asked whose it is, then sent; the instruction may come later", async () => {
  await write(MANAGER, photo("701"));
  assert.match(toManager()[0], /რომელ კლიენტს გავუგზავნო ეს ფოტო/);
  await write(MANAGER, "ანას");
  assert.deepEqual(photos.map((p) => [p.to, p.file]), [[ANNA, "701"]]);
});

test("a failed send is told to the manager, and the photo is kept", async () => {
  await askedFor(ANNA, { vehicle: "jeep" });
  photoError = "24 საათზე მეტი გავიდა";
  await write(MANAGER, "კი");
  assert.match(toManager().at(-1), /⚠️.*24 საათზე/);
  photoError = null;
  await write(MANAGER, "ჩემი ჯიპი");
  assert.deepEqual(plates(), ["gl-017-sh"]);
});

test("no model: the manager is told that the photo did not go", async () => {
  await write(MANAGER, photo("801", { text: "📷 ფოტო · გაუგზავნე ანას" }));
  assert.equal(photos.length, 0);
  assert.match(toManager()[0], /არ გაგზავნილა/);
});

test("the manager's words for a car", () => {
  const sedans = CARS.filter((c) => c.type === "sedan");
  const names = (list) => list?.map((c) => c.plate) ?? null;
  for (const t of ["ნიკუშასი", "ნიკასი გაუშვი", "1", "ფიუჟენი", "019", "NK-019-SH"]) assert.deepEqual(names(pickCars(t, sedans)), ["NK-019-SH"], t);
  for (const t of ["ჩემი", "2.", "ქემრი", "999", "ჩემი გაუგზავნე"]) assert.deepEqual(names(pickCars(t, sedans)), ["GT-999-RP"], t);
  for (const t of ["კი", "3", "ჩემი არა", "სხვას ვნახავ", "50 ლარი", "სედანი", "რომელი?", "50"]) assert.equal(pickCars(t, sedans), null, t);
  assert.equal(pickCars("ორივე", sedans).length, 2);
  assert.deepEqual(names(matchCars("ჩემი ჯიპის ფოტოები")), ["GL-017-SH"]);
  assert.deepEqual(names(matchCars("ჩემი სედანი")), ["GT-999-RP"]);
  assert.equal(pickCars("ჩემი ჯიპი", sedans), null);
  assert.equal(matchCars("გამარჯობა").length, 0);
  assert.equal(carLabel(sedans[1]), "GT-999-RP Toyota Camry (შენი)");
});

test("names and signed addresses", () => {
  const list = [{ channel: "whatsapp", id: "995555123456", profileName: "ანა" }, { channel: "whatsapp", id: "7900", profileName: "Nika" }, { channel: "instagram", id: "9", profileName: "Анастасия" }];
  const ids = (t) => namedChats(t, list).map((c) => c.id);
  assert.deepEqual(ids("გაუგზავნე Anna-ს"), ["995555123456"]);
  assert.deepEqual(ids("555 12 34 56 ამას"), ["995555123456"]);
  assert.deepEqual(ids("ნიკუშასი გაუგზავნე"), []);
  const q = Object.fromEntries(new URL(signedMediaUrl("123")).searchParams);
  assert.equal(validMediaUrl({ ...q, id: "124" }), false);
  assert.equal(validMediaUrl(q, Date.now() + 2 * 60 * 60 * 1000), false);
});
