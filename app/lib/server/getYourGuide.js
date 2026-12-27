// GetYourGuide's booking e-mails ("Booking - S761815 - GYG…") become confirmed
// bookings in the admin panel, with every detail of the mail and what is left
// after GetYourGuide's commission. Read by fixed rules, not by a model: names,
// phones and amounts have to be exact. mailReader.js calls this for new mails.
//
// Anyone can write "GetYourGuide" as a sender name, so a mail counts only when
// Gmail itself has verified that it comes from getyourguide.com (DMARC).
//
// Other mails about a booking already here (a change, a cancellation) do not
// alter it: they put a warning on it, and the admin decides.

import { BOOKING_STATUSES, GETYOURGUIDE_COMMISSION } from "../bookingModel";
import { SITE_URL } from "../siteConfig";
import { GYG_REFERENCE, buildBooking, storeNewBooking } from "./newBookings";
import { notifyNewBooking, sendTelegram } from "./notifyBooking";
import { readDoc, writeDoc } from "./serverStore";

const REFERENCE = /\bGYG[A-Z0-9]{6,20}\b/;
const LABELS = [
  "Reference number",
  "Number of participants",
  "Main customer",
  "Tour language",
  "Pickup location",
  "Meeting point",
  "Pickup",
  "Add-ons",
  "Price",
  "Date",
];
// The names of the mail's icons, which copied text carries along.
const ICONS = /^(logo|ticket-booking|calendar|users|single-person|globe|pin|currency)$/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const LANGUAGE_CODES = { english: "en", russian: "ru", turkish: "tr", arabic: "ar", georgian: "ka" };

export function isFromGetYourGuide(mail) {
  const domain = String(mail.fromEmail || "").toLowerCase().split("@").pop();
  // reply.getyourguide.com carries the travellers' own messages.
  if (!/(^|\.)getyourguide\.com$/.test(domain) || domain.startsWith("reply.") || mail.folder === "Spam") return false;
  const [server, ...results] = String(mail.auth || "").split(";").map((part) => part.trim());
  return server === "mx.google.com" && results.some((r) => /^dmarc=pass\b.*\bheader\.from=([\w-]+\.)*getyourguide\.com$/is.test(r));
}

const NOT_NEW = /cancel|chang|modif|updat|reschedul|refund|remind|question|message|review/i;

// A new booking, going by the subject and the opening line (never by the
// details: a cancellation may list the same ones).
export function isNewBookingMail(mail) {
  const subject = String(mail.subject || "");
  if (!REFERENCE.test(subject) || NOT_NEW.test(subject)) return false;
  const opening = String(mail.texts?.[0] || mail.text || "").split(START)[0];
  return /booking/i.test(subject) && !/\bcancel/i.test(opening);
}

const lines = (text) =>
  String(text || "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !ICONS.test(l) && !/^\[?Open in Google Maps\]?$/i.test(l));

// "1,110.00", "1.110,00", "110.5", "1,110"
function parseAmount(text) {
  let s = text.replace(/\s/g, "");
  const decimal = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  if (decimal >= 0) {
    const both = s.includes(",") && s.includes(".");
    const digits = s.length - decimal - 1;
    s = both || digits !== 3 ? `${s.slice(0, decimal).replace(/[.,]/g, "")}.${s.slice(decimal + 1)}` : s.replace(/[.,]/g, "");
  }
  return Number(s);
}

const SYMBOLS = { $: "USD", US$: "USD", "€": "EUR", "£": "GBP", "₾": "GEL" };

export function parsePrice(text) {
  const s = String(text || "").replace(/\s+/g, " ");
  const unit = "([A-Z]{1,2}\\$|[$€£₾]|\\b[A-Z]{3}\\b)";
  const amount = "(\\d[\\d.,]*\\d|\\d)";
  const m = new RegExp(`${unit} ?${amount}`).exec(s);
  const [currency, value] = m ? [m[1], m[2]] : (new RegExp(`${amount} ?${unit}`).exec(s) || []).slice(1).reverse();
  const code = SYMBOLS[currency] || (["USD", "EUR", "GBP", "GEL"].includes(currency) ? currency : "");
  const total = value ? parseAmount(value) : NaN;
  return code && total > 0 ? { total, currency: code } : null;
}

export function parseDate(text) {
  const s = String(text || "").replace(/\s+/g, " ");
  const us = /\b([A-Z][a-z]{2,8})\.? (\d{1,2}),? (\d{4})/.exec(s);
  const eu = /\b(\d{1,2})\.? ([A-Z][a-z]{2,8})\.?,? (\d{4})/.exec(s);
  const [month, day, year] = us ? [us[1], us[2], us[3]] : eu ? [eu[2], eu[1], eu[3]] : [];
  const m = MONTHS.indexOf(String(month || "").slice(0, 3).toLowerCase()) + 1;
  if (!m || Number(day) < 1 || Number(day) > 31) return null;
  const clock = /\b(\d{1,2}):(\d{2}) ?([AP]M)?/i.exec(s);
  let time = "";
  if (clock) {
    let hour = Number(clock[1]);
    if (clock[3]) hour = (hour % 12) + (/pm/i.test(clock[3]) ? 12 : 0);
    time = `${String(hour).padStart(2, "0")}:${clock[2]}`;
  }
  return { date: `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`, time };
}

// What a mail must have to become a booking, and its test.
const REQUIRED = {
  "Reference number": (s) => REFERENCE.test(s),
  Date: (s) => Boolean(parseDate(s)),
  Price: (s) => Boolean(parsePrice(s)),
};
const START = /Reference\s+number/i;

// The text between the mail's labels. Labels on lines of their own are tried
// first: a tour's name or a hotel may contain "Price" or "Date" too.
function sections(text) {
  const start = text.search(START);
  if (start < 0) return null;
  const body = text.slice(start);
  const names = LABELS.map((l) => l.replace(" ", "\\s+")).join("|");
  for (const pattern of [`^[ \\t]*(${names})[ \\t]*:?[ \\t]*$`, `^[ \\t]*(${names})\\b[ \\t]*:?`, `\\b(${names})\\b:?`]) {
    const found = {};
    const marks = [...body.matchAll(new RegExp(pattern, "gim"))];
    marks.forEach((m, i) => {
      const label = LABELS.find((l) => l.toLowerCase() === m[1].replace(/\s+/g, " ").toLowerCase());
      const value = body.slice(m.index + m[0].length, marks[i + 1]?.index ?? body.length);
      // The first one, or the first that is really a date, a price...
      if (found[label] === undefined || (REQUIRED[label] && !REQUIRED[label](found[label]))) found[label] = value;
    });
    if (Object.entries(REQUIRED).every(([label, ok]) => ok(found[label] || ""))) {
      return { ...found, head: text.slice(0, start) };
    }
  }
  return null;
}

// Why a mail could not be read, for the admin: what is not in its text.
function missingFrom(texts) {
  if (!texts.length) return "მეილის ტექსტი ცარიელია";
  const all = texts.join("\n");
  if (!START.test(all)) return "არ ჩანს „Reference number“";
  const missing = [
    !parseDate(all) && "თარიღი",
    !parsePrice(all) && "ფასი",
    !/Main\s+customer/i.test(all) && "კლიენტი",
  ].filter(Boolean);
  return missing.length ? `არ ჩანს: ${missing.join(", ")}` : "უცნობი განლაგება";
}

/** The details of a booking mail's text, or null when it cannot be read for sure. */
export function parseBookingText(text) {
  const s = sections(String(text || ""));
  if (!s) return null;
  // Without this phrase the top of the mail is no tour name.
  const [, booked = ""] = s.head.split(/has\s+been\s+booked\s*[:!.]?/i);
  const head = lines(booked);
  const [title, ...rest] = [...new Set(head)];
  const customer = lines(s["Main customer"]);
  const customerText = customer.join("\n");
  const name = customer.find((l) => !/@/.test(l) && !/^(phone|language|e-?mail)\b/i.test(l)) || "";
  if (!name) return null;

  let adults = 0;
  let children = 0;
  const participants = lines(s["Number of participants"]).join(", ");
  for (const [, n, kind] of participants.matchAll(/(\d+)\s*[x×]\s*([^,\d]+)/gi)) {
    if (/child|infant|baby|kid|toddler|youth/i.test(kind)) children += Number(n);
    else adults += Number(n);
  }
  const language = /Language:\s*([^\n(]+)/i.exec(customerText)?.[1].trim() || "";
  return {
    reference: REFERENCE.exec(s["Reference number"])[0],
    title: title || "",
    option: rest.join(" · "),
    ...parseDate(s.Date),
    participants,
    adults,
    children,
    name,
    email: /[^\s<>]+@[^\s<>]+/.exec(customerText)?.[0] || "",
    phone: /Phone:?\s*(\+?[\d\s()-]{7,24}\d)/i.exec(customerText)?.[1].trim() || "",
    language,
    tourLanguage: lines(s["Tour language"]).join(", "),
    pickup: lines(s["Pickup location"] || s.Pickup || s["Meeting point"]).join(", "),
    ...parsePrice(s.Price),
  };
}

const clip = (value, max) => String(value || "").slice(0, max);

function toBooking(details, mail, account) {
  const productId = /\bS\d{3,}\b/.exec(mail.subject)?.[0] || "";
  return buildBooking({
    bookingId: details.reference,
    status: BOOKING_STATUSES.CONFIRMED,
    type: "tour",
    tourTitle: clip(details.title, 300) || `GetYourGuide ${productId}`.trim(),
    tourType: /private/i.test(details.option || details.title) ? "private" : "group",
    customer: {
      fullName: clip(details.name, 120),
      phone: details.phone,
      email: clip(details.email, 160),
      language: LANGUAGE_CODES[details.language.toLowerCase()] || "en",
    },
    trip: {
      date: details.date,
      time: details.time,
      adults: Math.max(details.adults, details.children ? 0 : 1),
      children: details.children,
      pickup: clip(details.pickup, 400),
      participants: clip(details.participants, 300),
      tourLanguage: clip(details.tourLanguage, 100),
    },
    pricing: { total: details.total, currency: details.currency, commissionPercent: GETYOURGUIDE_COMMISSION, prepaid: true },
    source: "getyourguide",
    partner: {
      name: "getyourguide",
      reference: details.reference,
      productId,
      option: clip(details.option, 300),
      customerLanguage: clip(details.language, 60),
      mailId: mail.id,
      threadId: mail.threadId || "",
      account: account || "",
    },
    by: "GetYourGuide",
  });
}

// A later mail about a booking that is here: a warning on it.
async function markUpdate(reference, mail) {
  const booking = await readDoc("bookings", reference);
  if (!booking || mail.receivedAt <= (Number(booking.partnerUpdate?.at) || 0)) return;
  await writeDoc(
    "bookings",
    reference,
    { partnerUpdate: { subject: clip(mail.subject, 300), at: mail.receivedAt, seen: false } },
    { merge: true }
  );
}

/**
 * Adds the bookings among `mails` (parsed by mailReader.js); returns the ids
 * of the mails that became a booking. One bad mail never stops the others.
 * `total` collects what happened, for the admin's button. `failed` collects
 * the ids of the mails to try again (the database was down); the team was
 * told about the ones in `told` already.
 */
export async function importPartnerMails(mails, account, { upcomingOnly = false, notify = true, total, failed, told } = {}) {
  const booked = new Set();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tbilisi" });
  // Oldest first, so a change comes after the booking it is about.
  for (const mail of [...mails].sort((a, b) => a.receivedAt - b.receivedAt)) {
    if (!isFromGetYourGuide(mail)) continue;
    const reference = REFERENCE.exec(mail.subject)?.[0];
    if (!reference) continue;
    try {
      if (!isNewBookingMail(mail)) {
        await markUpdate(reference, mail);
        continue;
      }
      const texts = (mail.texts?.length ? mail.texts : [mail.text]).filter(Boolean);
      const details = texts.map(parseBookingText).find((d) => d?.reference === reference);
      if (!details || !GYG_REFERENCE.test(reference)) {
        const reason = missingFrom(texts);
        total?.unreadable.push(`${reference} (${reason})`);
        if (notify) {
          await sendTelegram(
            `⚠️ GetYourGuide-ის ჯავშანი ${reference} ავტომატურად ვერ წავიკითხე (${reason}). ნახეთ მეილი და დაამატეთ ხელით: ${SITE_URL}/admin → „ჯავშნები“.`,
            "getyourguide"
          );
        }
        continue;
      }
      if (upcomingOnly && details.date < today) {
        if (total) total.past++;
        continue;
      }
      const booking = toBooking(details, mail, account);
      let result;
      try {
        result = await storeNewBooking(booking);
      } catch {
        failed?.add(mail.id);
        if (told?.has(mail.id)) continue;
        // Saved nowhere: the team still gets every detail.
        await notifyNewBooking(booking, "⚠️ GetYourGuide-ის ჯავშანი ვერ შეინახა! დაამატეთ ხელით ადმინში.");
        total?.unreadable.push(reference);
        booked.add(mail.id);
        continue;
      }
      if (total) total[result === "exists" ? "existing" : "created"]++;
      if (result === "exists") continue;
      booked.add(mail.id);
      if (notify) {
        await notifyNewBooking(booking, "✅ GetYourGuide: დადასტურებული ჯავშანი დაემატა ადმინში");
        const { pushNewBooking } = await import("./pushDevices");
        await pushNewBooking(booking);
        // The booking is stored: whatever happens here, its mail is done.
        await import("./tourRequests").then((m) => m.sendBookingToManager(booking)).catch((err) => console.error("[getyourguide] manager:", reference, err?.message || err));
      }
    } catch (err) {
      failed?.add(mail.id);
      console.error("[getyourguide]", reference, err?.message || err);
    }
  }
  return booked;
}
