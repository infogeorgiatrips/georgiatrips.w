// Instant notifications for the team's Android app (GeorgiaTrips მართვა),
// through Firebase Cloud Messaging. A phone registers itself after an admin
// signs in (/api/admin/devices); the list is kept in Neon, inbox_config
// "devices": { list: { <token>: { uid, email, at } } }.
//
// Sends nothing without the Admin SDK's credentials or a registered phone, and
// a failure never fails the booking or the message it is about.

import { getMessaging } from "firebase-admin/messaging";
import { getAdminApp, getAdminDb } from "./adminAuth";
import { getConfig, setConfig, setConfigEntry } from "./inboxStore";

const KEY = "devices";
const MAX_DEVICES = 30;
const TIMEOUT_MS = 6000;
const GONE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

const clip = (value, max) => {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const devices = async () => (await getConfig(KEY))?.list || {};

export const validToken = (token) => typeof token === "string" && /^[\w:.-]{60,4096}$/.test(token);

export async function registerDevice(token, { uid, email }) {
  await setConfigEntry(KEY, "list", token, { uid, email: email || "", at: Date.now() });
  const list = Object.entries(await devices());
  if (list.length > MAX_DEVICES) {
    list.sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    await setConfig(KEY, { list: Object.fromEntries(list.slice(0, MAX_DEVICES)) });
  }
}

export async function removeDevices(tokens) {
  const list = await devices();
  const left = Object.fromEntries(Object.entries(list).filter(([token]) => !tokens.includes(token)));
  if (Object.keys(left).length < Object.keys(list).length) await setConfig(KEY, { list: left });
}

// Someone whose isAdmin was switched off keeps the app installed: customers'
// names and messages must not reach that phone any more.
async function admins(list) {
  const uids = [...new Set(Object.values(list).map((d) => d.uid))];
  const db = getAdminDb();
  const docs = await db.getAll(...uids.map((uid) => db.collection("users").doc(uid)));
  return new Set(docs.filter((d) => d.exists && d.data()?.isAdmin === true).map((d) => d.id));
}
let adminCache = { at: 0, uids: new Set(), asked: "" };
async function stillAdmins(list) {
  const asked = Object.values(list).map((d) => d.uid).sort().join();
  if (adminCache.asked !== asked || Date.now() - adminCache.at > 10 * 60 * 1000) {
    adminCache = { at: Date.now(), uids: await admins(list), asked };
  }
  return adminCache.uids;
}

// `messages`: data-only, so the app itself decides what to show (not twice,
// and not for a chat that is open on the screen).
async function deliver(messages) {
  const app = getAdminApp();
  if (!app || !process.env.DATABASE_URL || !messages.length) return 0;
  const list = await devices();
  if (!Object.keys(list).length) return 0;
  const allowed = await stillAdmins(list);
  const tokens = Object.keys(list).filter((token) => allowed.has(list[token].uid));
  if (!tokens.length) return 0;

  const gone = new Set();
  let sent = 0;
  for (const data of messages) {
    const res = await getMessaging(app).sendEachForMulticast({ tokens, data, android: { priority: "high", ttl: 24 * 60 * 60 * 1000 } });
    sent += res.successCount;
    res.responses.forEach((r, i) => GONE.has(r.error?.code) && gone.add(tokens[i]));
  }
  if (gone.size) await removeDevices([...gone]);
  return sent;
}

async function safely(messages) {
  let timer;
  try {
    return await Promise.race([deliver(messages), new Promise((done) => (timer = setTimeout(() => done(0), TIMEOUT_MS)))]);
  } catch (err) {
    console.error("[push]", err?.message || err);
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

function bookingMessage(booking, event) {
  const { trip = {}, customer = {} } = booking;
  const transfer = booking.type === "transfer";
  const route = transfer && trip.pickup && trip.dropoff ? `${trip.pickup} → ${trip.dropoff}` : booking.tourTitle;
  const date = trip.date && trip.date !== "by_agreement" ? trip.date : "თარიღი შესათანხმებელია";
  return {
    title: clip(`${event} ${transfer ? "ტრანსფერი" : "ჯავშანი"}: ${route}`, 160),
    body: clip([date, trip.time, customer.fullName, `${trip.totalPeople || 1} მგზავრი`].filter(Boolean).join(" · "), 240),
  };
}

/** A booking that has just been saved. `by`: the admin who typed it in; their own phone stays quiet. */
export async function pushNewBooking(booking) {
  return safely([{ kind: "booking", id: String(booking.bookingId), by: booking.admin?.createdBy || "", status: String(booking.status || ""), ...bookingMessage(booking, "ახალი") }]);
}

/** A booking an admin has just confirmed: `id` and `booking` of its document. `at` lets a phone that already knows stay quiet. */
export async function pushConfirmedBooking(id, booking) {
  const at = booking.admin?.confirmedAt?.toMillis?.() || Date.now();
  return safely([{ kind: "confirmed", id: String(id), at: String(at), ...bookingMessage(booking, "დადასტურდა") }]);
}

/** New customer messages: [{ channel, id, name, text, at }]. */
export async function pushChats(items) {
  return safely(
    items.slice(0, 10).map(({ channel, id, name, text, at }) => ({
      kind: "chat",
      channel,
      id: String(id),
      title: clip(name || (channel === "whatsapp" ? `+${id}` : "კლიენტი"), 80),
      body: clip(text, 400),
      at: String(at || Date.now()),
    }))
  );
}
