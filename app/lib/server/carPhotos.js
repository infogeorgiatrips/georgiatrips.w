// Car photos for customers. A customer asks what the car looks like; the
// manager is asked which car goes (every car on its own line), and only the
// car they confirm is sent. The customer never hears about that question.
// The manager may also ask for it themselves ("send them my jeep's photos"),
// or send a photo to be passed on. Photos they want for themselves, or for a
// customer we cannot tell, go into their own chat without a question. inboxAi.js decides when; this file knows
// the cars, sends the photos and remembers what was asked.
//
// Cars and photos: scripts/import-cars.mjs → cars.json + public/car-photos/.

import crypto from "node:crypto";
import cars from "./cars.json";
import { SITE_URL } from "../siteConfig";
import { getConfig, setConfig } from "./inboxStore";
import { sendTelegram } from "./notifyBooking";
import { sendToManager, withoutContacts } from "./tourRequests";
import { downloadMedia, sendPhoto as sendWhatsAppPhoto } from "./whatsapp";
import { sendPhoto as sendPagePhoto } from "./messenger";
import { sendEmail } from "./gmailApi";

export const CARS = cars;
const TYPE_NAMES = { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი", sprinter: "სპრინტერი" };

export const carByPlate = (plate) => cars.find((c) => c.plate === String(plate || "").trim().toUpperCase()) || null;
export const carsOfType = (type) => {
  const found = cars.filter((c) => c.type === String(type || "").toLowerCase());
  return found.length ? found : cars;
};
// As the manager sees it. Never sent to a customer.
export const carLabel = (c) => `${c.plate} ${c.name} ${c.mine ? "(შენი)" : c.owner}`.trim();
const numbered = (lines) => lines.map((line, i) => `${i + 1}. ${line}`).join("\n");

// ── Which car the manager means ──────────────────────────────────────

const MODEL_WORDS = {
  "NK-019-SH": /fusion|ford|ფიუჟენ|ფიუჯენ|ფუჟენ|ფიუზენ|ფორდ/i,
  "GL-017-SH": /wrangler|რანგლერ|ვრანგლერ/i,
  "GL-700-SH": /vito|viano|ვიტო|ვიანო/i,
  "GT-999-RP": /camry|toyota|ქემრი|კამრი|ქამრი|კემრი|ტოიოტა/i,
};
const TYPE_WORDS = {
  sedan: /sedan|სედან/i,
  minivan: /mini ?van|მინივენ|მინივან/i,
  jeep: /jeep|ჯიპ/i,
  sprinter: /sprinter|სპრინტერ/i,
};
const MINE = /(?<!\p{L})(ჩემ(ი|ს|ის|ია|იანი|ები)?|chemi|chemis)(?!\p{L})/iu;
// "ნიკუშასი", "ნიკას", "ნიკასი": the start of the name is enough.
const ownerWords = (c) => (c.owner ? new RegExp(`(?<!\\p{L})${c.owner.slice(0, 3)}`, "iu") : null);
const ALL = /ორივე|ყველა|\ball\b|\bboth\b/i;
const YES = /^(კი|კიი+|ჰო|ხო|დიახ|კარგი|ok|okay|yes|ki|xo|ho|👍|✅|გაუშვი|გაუგზავნე|ეგ|ეს|ეგ გაუშვი|ეს გაუშვი|კი გაუშვი|კი გაუგზავნე)$/iu;
// "not that one", or a price: more than a choice of car, so the model reads it.
const NOT_A_PICK = /(?<!\p{L})(არა|არ|ნუ|ვერ|სხვა|სხვას|გარდა|ara)(?!\p{L})|ლარ|₾|\bgel\b|[?？]/iu;

const plateDigits = (c) => c.plate.replace(/\D/g, "");

// Every car the words of `text` fit; [] when they name none. Each detail
// narrows the choice: "my sedan" is one car, "sedan" is two. A detail that
// only fits a car outside `from` ("my jeep", asked about sedans) means none of
// these.
export function matchCars(text, from = cars) {
  const t = String(text || "");
  const flat = t.toUpperCase().replace(/[\s-]/g, "");
  const byPlate = from.filter((c) => flat.includes(c.plate.replace(/-/g, "")) || new RegExp(`(?<!\\d)${plateDigits(c)}(?!\\d)`).test(t));
  if (byPlate.length) return byPlate;
  let found = from;
  let named = false;
  let elsewhere = false;
  const narrow = (fits) => {
    if (!from.some(fits)) {
      elsewhere ||= cars.some(fits);
      return;
    }
    named = true;
    found = found.filter(fits);
  };
  narrow((c) => Boolean(MODEL_WORDS[c.plate]?.test(t)) || t.toLowerCase().includes(c.name.toLowerCase()));
  if (MINE.test(t)) narrow((c) => c.mine);
  else narrow((c) => Boolean(ownerWords(c)?.test(t)));
  narrow((c) => TYPE_WORDS[c.type].test(t));
  return named && !elsewhere ? found : [];
}

// The cars a short answer to our question surely picks, without a model:
// "2", "კი" to a single car, "ნიკუშასი", "999", "ორივე". Otherwise null.
export function pickCars(text, options, { yes = true } = {}) {
  const t = String(text || "").trim().replace(/[.!,)\s]+$/u, "");
  if (!t || t.split(/\s+/).length > 5 || NOT_A_PICK.test(t)) return null;
  if (/^\d{1,2}$/.test(t)) return options[Number(t) - 1] ? [options[Number(t) - 1]] : null;
  if (yes && options.length === 1 && YES.test(t)) return options;
  if (ALL.test(t)) return options;
  const found = matchCars(t, options);
  return found.length === 1 ? found : null;
}

export const wantsAll = (text) => ALL.test(String(text || ""));
export const isNumber = (text) => /^\s*\d{1,2}\s*[.)]?\s*$/.test(String(text || ""));
export const isYes = (text) => YES.test(String(text || "").trim());

// Whom the photos are for, in the manager's words: "გამომიგზავნე" (send me),
// "გაუგზავნე" (send them).
const TO_ME = /მომიგზავნ|მომიგდ|ჩამიგდ|ჩამიყარ|მომიყარ|მომაწოდ|მომეც|მაჩვენ|მანახ|(?:ga(?:d)?mo|mo)migzavn|chamigd|machven|manax|\bsend me\b|\bshow me\b|пришли(?:те)?\s+мне|скинь(?:те)?\s+мне|мне\s+(?:пришли|скинь|отправь)/iu;
const TO_CUSTOMER = /უგზავნ|უგდ|უყარ|გადაეც|აჩვენოთ|კლიენტ|ugzavn|klient|client|customer|\bsend (?:him|her|them)\b|отправь(?:те)? (?:ему|ей|им)|клиент/iu;
export const wantsForSelf = (text) => TO_ME.test(String(text || ""));
export const wantsForCustomer = (text) => !wantsForSelf(text) && TO_CUSTOMER.test(String(text || ""));

const PHOTO_WORDS = /photo|picture|\bpics?\b|фот|снимк|картинк|ფოტო|სურათ|\bfoto|\bsurat|fotoğraf|resim|resmi|صور|תמונ/iu;
const CAR_WORDS = /\bcars?\b|vehicle|sedan|mini ?van|minibus|\bvan\b|jeep|sprinter|машин|авто|седан|минив[эе]н|джип|მანქან|სედან|მინივენ|ჯიპ|სპრინტერ|manqan|araba|\baraç|سيار|רכב|מכונית/iu;
export const mentionsPhotos = (text) => PHOTO_WORDS.test(String(text || ""));
// For when the model misses it.
export const asksForCarPhotos = (text) => mentionsPhotos(text) && CAR_WORDS.test(String(text || ""));

// ── Fixed texts to the customer ──────────────────────────────────────

const SOON = {
  en: "Of course! We will send you photos of the car shortly.",
  ka: "რა თქმა უნდა! მანქანის ფოტოებს მალე გამოგიგზავნით.",
  ru: "Конечно! Скоро пришлём вам фотографии машины.",
  uk: "Звичайно! Незабаром надішлемо вам фотографії авто.",
  tr: "Elbette! Aracın fotoğraflarını kısa süre içinde göndereceğiz.",
  ar: "بالتأكيد! سنرسل لكم صور السيارة قريبًا.",
  he: "בוודאי! נשלח לכם תמונות של הרכב בקרוב.",
};
export const photosSoonText = (code) => SOON[code] || SOON.en;
// What the customer must not read in a reply about photos.
export const TELLS_TOO_MUCH = /manager|partner|მენეჯერ|პარტნიორ|менеджер|партн[её]р|müdür|yönetici|مدير|מנהל/iu;
const EMAIL_TEXT = {
  en: "Hello,\n\nPlease find the photos attached.\n\nBest regards,\nGeorgia Trips",
  ka: "გამარჯობა,\n\nფოტოები თან ერთვის.\n\nპატივისცემით,\nGeorgia Trips",
  ru: "Здравствуйте!\n\nФотографии во вложении.\n\nС уважением,\nGeorgia Trips",
  tr: "Merhaba,\n\nFotoğraflar ektedir.\n\nSaygılarımızla,\nGeorgia Trips",
};

// ── Sending ──────────────────────────────────────────────────────────

// A photo is { url, load }: Messenger and Instagram fetch the address
// themselves, WhatsApp and e-mail get the file. Returns how many went out;
// throws when none did.
async function sendPhotos({ channel, id, languageCode = "en" }, photos) {
  if (channel === "email") {
    const files = await Promise.all(photos.map((p) => p.load()));
    await sendEmail({ to: id, text: EMAIL_TEXT[languageCode] || EMAIL_TEXT.en, source: "ai", files });
    return photos.length;
  }
  const one = async (p) =>
    channel === "whatsapp" ? sendWhatsAppPhoto({ to: id, file: await p.load(), source: "ai", ...(p.caption ? { caption: p.caption } : {}) }) : sendPagePhoto({ to: id, url: p.url, channel, source: "ai" });
  let sent = 0;
  let failure = null;
  for (let i = 0; i < photos.length; i += 4) {
    const results = await Promise.allSettled(photos.slice(i, i + 4).map(one));
    for (const r of results) {
      if (r.status === "fulfilled") sent++;
      else failure = r.reason;
    }
    // Nothing of the first few went out (a closed 24-hour window): stop.
    if (!sent) throw failure;
  }
  if (failure) console.error("[car photos] some photos not sent:", channel, failure?.message || failure);
  return sent;
}

// `caption` (under the first photo) is only for the manager.
export function sendCar(target, car, { caption = "", most = Infinity } = {}) {
  const photos = Array.from({ length: Math.min(car.photos, most) }, (_, i) => {
    const url = `${SITE_URL}/car-photos/${car.plate.toLowerCase()}/${i + 1}.jpg`;
    return {
      url,
      caption: i === 0 ? caption : "",
      load: async () => {
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`ფოტო ვერ ჩაიტვირთა (${res.status})`);
        return new File([await res.arrayBuffer()], `car-${i + 1}.jpg`, { type: "image/jpeg" });
      },
    };
  });
  return sendPhotos(target, photos);
}

// Into the manager's own chat, each car with its name. Many cars: a few each.
export async function sendCarsToManager(managerId, list) {
  for (const car of list) await sendCar({ channel: "whatsapp", id: managerId }, car, { caption: carLabel(car), most: list.length > 2 ? 3 : Infinity });
}

export const forwardMedia = (target, mediaIds) =>
  sendPhotos(target, mediaIds.map((id) => ({ url: signedMediaUrl(id), load: () => downloadMedia(id) })));

// Meta must fetch the manager's photo without our token to show it in
// Messenger or Instagram: a signed address that works for an hour
// (api/whatsapp/photo).
const signature = (id, until) => crypto.createHmac("sha256", process.env.WHATSAPP_APP_SECRET || "").update(`photo:${id}:${until}`).digest("hex");
export function signedMediaUrl(id, now = Date.now()) {
  const until = now + 60 * 60 * 1000;
  return `${SITE_URL}/api/whatsapp/photo?id=${encodeURIComponent(id)}&until=${until}&sig=${signature(id, until)}`;
}
export function validMediaUrl({ id, until, sig }, now = Date.now()) {
  if (!process.env.WHATSAPP_APP_SECRET || !/^\d+$/.test(id || "") || !(Number(until) > now)) return false;
  const expected = Buffer.from(signature(id, until));
  const given = Buffer.from(String(sig || ""));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// ── What was asked (inbox_config "car_photos") ───────────────────────
//   items      questions about one customer's car: { channel, id, summary,
//              languageCode, options: [plate], messageIds, status, at }
//              status: waiting → sent, or "other" (the manager finds another
//              car and will send its photos)
//   choice     "which customer?": { messageId, targets, plates, media, at }
//   forwarded  the manager's photos already passed on (media ids)
//   last       the customer the manager's last photo went to
const KEY = "car_photos";
const ASK_FOR_MS = 3 * 24 * 60 * 60 * 1000;
const ASK_AGAIN_MS = 6 * 60 * 60 * 1000;
export const sameChat = (a, b) => a?.channel === b?.channel && a?.id === b?.id;

export async function photoState() {
  const saved = (await getConfig(KEY)) || {};
  const recent = (x, ms) => x && Date.now() - x.at < ms;
  return {
    items: (saved.items || []).filter((a) => recent(a, ASK_FOR_MS)),
    choice: recent(saved.choice, ASK_AGAIN_MS) ? saved.choice : null,
    forwarded: saved.forwarded || [],
    last: saved.last || null,
  };
}

const saveItems = (items) => setConfig(KEY, { items: items.slice(0, 20) });

export async function setAsk(target, patch) {
  const { items } = await photoState();
  await saveItems(items.map((a) => (sameChat(a, target) ? { ...a, ...patch } : a)));
}

export async function noteForwarded(target, mediaIds) {
  const { forwarded } = await photoState();
  await setConfig(KEY, { forwarded: [...mediaIds, ...forwarded].slice(0, 100), last: { channel: target.channel, id: target.id, at: Date.now() }, choice: null });
}

// The same question as part of the request itself, so the manager gets one
// message: { text, options, remember(messageId) }, or null when this customer's
// photos are already asked for or sent.
export async function photoQuestion({ channel, id, languageCode, summary = "", options }) {
  const { items } = await photoState();
  if (items.some((a) => sameChat(a, { channel, id })) || !options.length) return null;
  return {
    text: `📷 რომელი მანქანის ფოტო გავუგზავნო? მომწერეთ ნომერი.\n${numbered(options.map(carLabel))}`,
    remember: async (messageId) => {
      const entry = { channel, id, languageCode, summary, options: options.map((c) => c.plate), messageIds: [messageId].filter(Boolean), withRequest: true, status: "waiting", at: Date.now() };
      await saveItems([entry, ...(await photoState()).items.filter((a) => !sameChat(a, entry))]);
    },
  };
}

// Asks the manager which of `options` goes to this customer. `byCustomer`:
// the customer asked for photos (not the manager), so once is enough while
// the answer is awaited.
export async function askWhichCar({ channel, id, languageCode, summary = "", options, wanted = "", byCustomer = false }) {
  const { items } = await photoState();
  const old = items.find((a) => sameChat(a, { channel, id }));
  const plates = options.map((c) => c.plate);
  if (byCustomer && old && old.status !== "sent" && Date.now() - old.at < ASK_AGAIN_MS && old.options.join() === plates.join()) return false;

  const details = withoutContacts(summary).split(/;\s*/).filter(Boolean).join(" · ");
  const type = TYPE_NAMES[String(wanted).toLowerCase()];
  const text =
    !byCustomer
      ? // The manager has just got the photos of all of these.
        `🚗 კლიენტს გავუგზავნი იმას, რომლის ნომერსაც მომწერთ:\n${numbered(options.map(carLabel))}`
      : `🚗 კლიენტი ითხოვს მანქანის ფოტოებს${type ? ` (${type})` : ""}.` +
    (details ? `\n${details}` : "") +
    `\n\nრომელი გავუგზავნო? მომწერეთ ნომერი.\n${numbered(options.map(carLabel))}`;
  const result = await sendToManager(text);
  if (result.ok) {
    const entry = { channel, id, languageCode, summary: details, options: plates, messageIds: [result.messageId].filter(Boolean), status: "waiting", at: Date.now() };
    await saveItems([entry, ...items.filter((a) => a !== old)]);
  } else {
    await sendTelegram(`📷 კლიენტი მანქანის ფოტოებს ელოდება, მენეჯერს ვერ ვკითხე (${result.how}). გთხოვთ, გაუგზავნოთ თქვენ.\n\n${text}\n\nადმინი: ${SITE_URL}/admin`, "inbox-ai").catch(() => {});
  }
  return result.ok;
}

// The manager wants something sent, but it is not clear to whom.
export async function askWhichCustomer({ targets: all, plates = [], media = [] }) {
  // The same order twice in the list (two chats of one trip) is one line.
  const lineOf = (t) => (t.label || t.summary || "კლიენტი (დეტალების გარეშე)").replace(/\s*\n\s*/g, "; ").slice(0, 70);
  const targets = all.filter((t, i) => all.findIndex((x) => lineOf(x) === lineOf(t)) === i);
  const lines = targets.slice(0, 5).map(lineOf);
  const what = media.length ? (media.length > 1 ? "ეს ფოტოები" : "ეს ფოტო") : "მანქანის ფოტოები";
  const result = await sendToManager(
    lines.length
      ? `📷 რომელ კლიენტს გავუგზავნო ${what}?\n${numbered(lines)}\n\nმომწერეთ ნომერი ან კლიენტის სახელი.`
      : `📷 რომელ კლიენტს გავუგზავნო ${what}? მომწერეთ კლიენტის ტელეფონი ან სახელი.`
  );
  if (!result.ok) return;
  const kept = targets.slice(0, 5).map(({ channel, id, summary, languageCode }) => ({ channel, id, summary, languageCode }));
  await setConfig(KEY, { choice: { messageId: result.messageId, targets: kept, plates, media, at: Date.now() } });
}

// The photos went to the manager, who had meant them for a customer we could
// not tell: said once, and a name or number they then write is enough.
export async function noteNotSent(plates) {
  const result = await sendToManager("📷 ფოტოები აქ გამოგიგზავნეთ, კლიენტთან არ წასულა. თუ კლიენტსაც უნდა, მომწერეთ მისი სახელი ან ტელეფონი.");
  if (result.ok) await setConfig(KEY, { choice: { messageId: result.messageId, targets: [], plates, media: [], at: Date.now() } });
}

export const clearChoice = () => setConfig(KEY, { choice: null });

// ── A customer the manager names ─────────────────────────────────────

const LATIN = { ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l", მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k", ღ: "g", ყ: "k", შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h", а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "p", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "iu", я: "ia" };
// One spelling for "ანა", "Анна" and "Anna": Latin letters, no doubles.
const spell = (text) =>
  [...String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")]
    .map((c) => LATIN[c] ?? c)
    .join("")
    .replace(/ph|f/g, "p")
    .replace(/y/g, "i")
    .replace(/([a-z])\1+/g, "$1");

// The chats whose number or name stands in the manager's words. A number
// settles it; a name may fit several. `contacts`: names saved on the phone.
export function namedChats(text, conversations, contacts = {}) {
  const numbers = (String(text || "").match(/\+?\d[\d\s()-]{4,}\d/g) || []).map((n) => n.replace(/\D/g, "").replace(/^0+/, "")).filter((n) => n.length >= 6);
  const byNumber = conversations.filter((c) => c.channel === "whatsapp" && numbers.some((n) => c.id.endsWith(n)));
  if (byNumber.length) return byNumber;
  // Not the owners of the cars: "ნიკუშასი გაუგზავნე" is a car.
  const owners = cars.filter((c) => c.owner).map((c) => spell(c.owner).slice(0, 3));
  const words = spell(text).split(/[^a-z]+/).filter((w) => w.length >= 3 && !owners.some((o) => w.startsWith(o)));
  return conversations.filter((c) =>
    [c.profileName, contacts[c.id]].filter(Boolean).some((name) => {
      const first = spell(name).split(/[^a-z]+/).find((w) => w.length >= 3);
      // Georgian endings follow the name: "ანას", "ჯონისთვის".
      return first && words.some((w) => w.startsWith(first) && /^(|s|is|m|ma|stvis|istvis|stan|istan)$/.test(w.slice(first.length)));
    })
  );
}
