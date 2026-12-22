// Learning from chats into the assistant's knowledge base (admin → "AI
// ასისტენტი"), which both the website chat and the inbox assistant read.
//
//   1. By hand: the admin selects text in a chat (usually the team's own
//      answer: a price quote, a rule, a condition) and presses "🧠 ასწავლე".
//      learnFromSelection() turns it into one general entry and publishes it.
//   2. By itself: every 30 minutes (api/cron/manager-window) autoLearnChats()
//      reads the team's new replies that carry facts (prices, conditions,
//      services) and publishes what any later customer could use, e.g.
//      "VIP Sprinter, 7 passengers: Tbilisi Airport → Bakuriani 800 ₾".
//
// Every entry is general: no customer names, contacts or one customer's trip
// dates. Each one is marked in "updatedBy" (ჩატიდან / ავტომატური), so the
// owner sees in the knowledge base where it came from and can archive or
// correct it there. An entry about the same thing is updated, not repeated.

import { generate } from "./inboxAi";
import { getConfig, listMessages, listMessagesBetween, listTeamMessagesAfter, setConfig, claimLock, releaseLock } from "./inboxStore";
import { isForwardTarget } from "./tourRequests";
import { listEntries, saveEntry, setEntryStatus } from "../ai/knowledgeStore.ts";
import { CATEGORIES } from "../ai/knowledgeEntry.ts";

const MAX_SELECTION = 4000;
const AUTO_ACTOR = "🤖 AI · ჩატიდან (ავტომატური)";
const LOCK = "chat_learn_lock";
// The first run reads the team's replies of the last few days.
const FIRST_RUN_BACKLOG_MS = 3 * 24 * 60 * 60 * 1000;
const BATCH = 8;
const CONTEXT_MS = 12 * 60 * 60 * 1000;

const clip = (text, max) => (String(text || "").length > max ? `${String(text).slice(0, max)}…` : String(text || ""));

const GUIDE = `You keep the knowledge base of the virtual assistant of Georgia Trips, a tour and transfer company in Batumi, Georgia. The assistant answers customers from it in any later chat, so every entry must be a general fact that helps with ANY future customer, not a note about one customer.

How to write an entry:
- Keep every price, vehicle type, route, number of passengers and luggage, extra (child seats, boosters), condition (cancellation, payment, winter tyres and chains, waiting time) exactly as the team wrote it, with the currency (GEL / ₾).
- Say what each price is for: per vehicle or per person, which vehicle, how many passengers, one way or return, and the season if the price depends on it (e.g. "winter season, February").
- Make it general: leave out the customer's name, phone, e-mail, flight numbers and their exact trip dates. Name a hotel only as the place it stands for ("a hotel in Bakuriani", "hotels in central Tbilisi").
- "title_en" / "title_ka": a short title (what it is about), in English and in correct Georgian.
- "content_en" / "content_ka": the fact in plain sentences, at most 600 characters each, in English and in correct Georgian.
- "category": one of ${CATEGORIES.join(", ")}.
- "keywords": words customers may use for it, in English, Georgian and Russian, comma separated (e.g. "sprinter, minibus, Bakuriani, airport, спринтер, бакуриани, სპრინტერი, ბაკურიანი").
- "useful": false if the text teaches nothing that a later customer could use (a greeting, small talk, "the driver is waiting at gate 3", a discount clearly given to one customer only).`;

const ENTRY_PROPS = {
  useful: { type: "BOOLEAN" },
  replaces: { type: "STRING", description: "id of the existing entry about the same thing, to update it; empty for a new entry" },
  title_en: { type: "STRING" },
  title_ka: { type: "STRING" },
  content_en: { type: "STRING" },
  content_ka: { type: "STRING" },
  category: { type: "STRING", enum: [...CATEGORIES] },
  keywords: { type: "STRING" },
};
const ENTRY_REQUIRED = ["useful", "title_en", "title_ka", "content_en", "content_ka", "category", "keywords"];

const ONE_SCHEMA = { type: "OBJECT", properties: ENTRY_PROPS, required: ENTRY_REQUIRED };
const MANY_SCHEMA = {
  type: "OBJECT",
  properties: { lessons: { type: "ARRAY", items: { type: "OBJECT", properties: ENTRY_PROPS, required: ENTRY_REQUIRED } } },
  required: ["lessons"],
};

const line = (m) => `${m.direction === "in" ? "Customer" : m.source === "ai" ? "AI" : "Team"}: ${clip(m.text, 1500)}`;

// The published and draft entries, short, so the model can update one
// instead of adding a near-duplicate.
async function existingList() {
  const entries = (await listEntries().catch(() => [])).filter((e) => e.status !== "archived").slice(0, 80);
  return {
    entries,
    text: entries.length ? entries.map((e) => `${e.id}: ${clip(e.title.en || e.title.ka, 120)}`).join("\n") : "(none yet)",
  };
}

// Saves one lesson: a new published entry, or an update of the one it
// replaces. Returns the entry, or null when there was nothing to save.
async function saveLesson(lesson, entries, actor) {
  if (!lesson?.useful) return null;
  const fields = {
    title: { en: clip(lesson.title_en, 200), ka: clip(lesson.title_ka, 200) },
    content: { en: clip(lesson.content_en, 1200), ka: clip(lesson.content_ka, 1200) },
    category: CATEGORIES.includes(lesson.category) ? lesson.category : "general",
    keywords: clip(lesson.keywords, 400),
    pinned: false,
  };
  if (!fields.title.en && !fields.title.ka) return null;
  if (!fields.content.en && !fields.content.ka) return null;
  const old = entries.find((e) => e.id === String(lesson.replaces || "").trim());
  // An entry the owner wrote or corrected by hand is never overwritten by the
  // automatic learning: it gets a new entry beside it instead.
  const mayReplace = old && (actor !== AUTO_ACTOR || old.updatedBy === AUTO_ACTOR);
  const saved = await saveEntry(mayReplace ? { ...fields, id: old.id, pinned: old.pinned } : fields, actor);
  return saved.status === "published" ? saved : setEntryStatus(saved.id, "published", actor);
}

// The admin selected `text` in a chat: learn it as one entry.
export async function learnFromSelection({ channel, id, text, actor }) {
  const selected = String(text || "").trim().slice(0, MAX_SELECTION);
  if (selected.length < 3) throw new Error("მონიშნეთ ჩატში ტექსტი, რომელიც AI-მ უნდა ისწავლოს.");
  const [messages, { entries, text: existing }] = await Promise.all([listMessages(channel, id, 14).catch(() => []), existingList()]);
  const context = messages.filter((m) => m.text).map(line).join("\n");
  const { out } = await generate(
    `${GUIDE}\n\nThe owner selected the text below in a customer chat for the assistant to learn and use whenever it helps a later customer. Write ONE entry from it; the chat around it only tells you what it is about. If an existing entry below is about the same thing (the same route and vehicle, the same rule), put its id in "replaces" and write the whole updated entry. The owner chose this text, so set "useful" to true unless it holds no fact at all.\n\nExisting entries:\n${existing}`,
    [{ role: "user", parts: [{ text: `Chat around it:\n${context || "(none)"}\n\nSelected text to learn:\n${selected}` }] }],
    ONE_SCHEMA,
    { budgetMs: 30000 }
  );
  const entry = await saveLesson({ ...out, useful: out.useful !== false }, entries, `${actor || "admin"} · ჩატიდან`);
  if (!entry) throw new Error("ამ ტექსტში სასწავლი ფაქტი ვერ ვიპოვე (ფასი, პირობა, სერვისი).");
  return { entry };
}

// A team reply worth reading: a price, numbers, or a longer explanation.
const FACTUAL = /(\d[\d\s.,]*\s*(₾|gel|lari|ლარ|лари|\$|usd|€|eur|km|კმ|км|hour|საათ|час))|price|ფას|цен|fiyat|cancel|გაუქმ|отмен|payment|გადახდ|оплат|included|შედის|включ/i;
const worthReading = (m) => m.text && (FACTUAL.test(m.text) || m.text.length >= 160);

// Reads the team's new replies (oldest first) and publishes what they teach.
// Runs every 30 minutes; the owner can switch it off ("ai".chatLearn false).
export async function autoLearnChats({ budgetMs = 40000, maxBatches = 3 } = {}) {
  const run = { read: 0, saved: 0, titles: [] };
  const saved = (await getConfig("ai")) || {};
  if (saved.chatLearn === false) return { ...run, off: true };
  if (!(await claimLock(LOCK, 2 * 60 * 1000))) return { ...run, busy: true };
  const started = Date.now();
  try {
    let cursor = Number(saved.chatLearnUpTo) || Date.now() - FIRST_RUN_BACKLOG_MS;
    for (let i = 0; i < maxBatches && Date.now() - started < budgetMs; i++) {
      const batch = await listTeamMessagesAfter(cursor, BATCH);
      if (!batch.length) break;
      const picked = batch.filter(worthReading);
      // The chats these replies are in, with the customer's messages before them.
      const chats = new Map();
      for (const m of picked) {
        const key = `${m.channel}:${m.conversationId}`;
        const c = chats.get(key) || { channel: m.channel, id: m.conversationId, from: m.timestamp, to: m.timestamp };
        c.to = m.timestamp;
        chats.set(key, c);
      }
      const excerpts = (
        await Promise.all(
          [...chats.values()].map(async (c) => {
            if (await isForwardTarget(c.channel, c.id)) return "";
            const messages = await listMessagesBetween(c.channel, c.id, c.from - CONTEXT_MS, c.to, 16);
            return messages.filter((m) => m.text).map(line).join("\n");
          })
        )
      ).filter(Boolean);
      if (excerpts.length) {
        const { entries, text: existing } = await existingList();
        const { out } = await generate(
          `${GUIDE}\n\nBelow are excerpts of customer chats. "Team" is a person of the company: what Team writes is always right. Read every Team message and write an entry for each general fact a later customer could use: a price with what it is for, a vehicle for a group size, a condition, a service, a route. At most 5 entries; none is a fine answer. If an existing entry below is about the same thing, put its id in "replaces" and write the whole updated entry (the newer price wins). Never write an entry that only repeats an existing one.\n\nExisting entries:\n${existing}`,
          [{ role: "user", parts: [{ text: excerpts.join("\n\n---\n\n") }] }],
          MANY_SCHEMA,
          { budgetMs: 30000 }
        );
        for (const lesson of (Array.isArray(out.lessons) ? out.lessons : []).slice(0, 5)) {
          const entry = await saveLesson(lesson, entries, AUTO_ACTOR).catch((err) => {
            console.error("[chat learning] entry not saved:", err?.message || err);
            return null;
          });
          if (entry) {
            run.saved++;
            run.titles.push(entry.title.ka || entry.title.en);
          }
        }
      }
      cursor = batch[batch.length - 1].timestamp;
      run.read += batch.length;
      await setConfig("ai", { chatLearnUpTo: cursor, chatLearnAt: Date.now() });
      await claimLock(LOCK, 0);
    }
  } finally {
    await releaseLock(LOCK).catch(() => {});
  }
  if (run.saved) {
    const total = (Number(saved.chatLearnSaved) || 0) + run.saved;
    await setConfig("ai", { chatLearnSaved: total, chatLearnLast: run.titles.slice(-5) });
  }
  return run;
}
