// Notifications on the traveller's phone (the GeorgiaTrips app): "your booking
// is confirmed" / "cancelled". The app registers its phone for a booking with
// the booking's own access token (/api/app/notify); the list is kept in Neon,
// inbox_config "customer_devices": { list: { <bookingId>: { token, lang, at } } }.
//
// The team's own phones are pushDevices.js. Like there, nothing is sent without
// the Admin SDK's credentials, and a failure never fails what it is about.

import crypto from "node:crypto";
import { getMessaging } from "firebase-admin/messaging";
import { getAdminApp } from "./adminAuth";
import { getConfig, setConfig, setConfigEntry } from "./inboxStore";

const KEY = "customer_devices";
const MAX_BOOKINGS = 500;
const TIMEOUT_MS = 6000;
const GONE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

const TEXTS = {
  ka: { confirmed: "ჯავშანი დადასტურდა ✅", cancelled: "ჯავშანი გაუქმდა" },
  en: { confirmed: "Booking confirmed ✅", cancelled: "Booking cancelled" },
  ru: { confirmed: "Бронирование подтверждено ✅", cancelled: "Бронирование отменено" },
  ar: { confirmed: "تم تأكيد الحجز ✅", cancelled: "تم إلغاء الحجز" },
};

const entries = async () => (await getConfig(KEY))?.list || {};

export const sameSecret = (given, stored) => {
  if (!given || !stored) return false;
  const [a, b] = [Buffer.from(String(given)), Buffer.from(String(stored))];
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** The caller has already checked that the phone holds the booking's access token. */
export async function registerBookingPhone(bookingId, token, lang) {
  await setConfigEntry(KEY, "list", bookingId, { token, lang: TEXTS[lang] ? lang : "en", at: Date.now() });
  const list = Object.entries(await entries());
  if (list.length > MAX_BOOKINGS) {
    list.sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    await setConfig(KEY, { list: Object.fromEntries(list.slice(0, MAX_BOOKINGS)) });
  }
}

/** Notifications switched off on this phone. */
export async function removeCustomerPhone(token) {
  const list = await entries();
  const left = Object.fromEntries(Object.entries(list).filter(([, entry]) => entry.token !== token));
  if (Object.keys(left).length < Object.keys(list).length) await setConfig(KEY, { list: left });
}

/** The message for a booking, or null when there is nothing to tell. Exported for the tests. */
export function customerNotice(booking, { token, lang }) {
  const title = (TEXTS[lang] || TEXTS.en)[booking?.status];
  if (!title) return null;
  const date = booking.trip?.date && booking.trip.date !== "by_agreement" ? booking.trip.date : "";
  const body = [booking.tourTitle, date, booking.bookingId].filter(Boolean).join(" · ").slice(0, 240);
  return {
    token,
    notification: { title, body },
    data: { bookingId: String(booking.bookingId || ""), status: booking.status, url: "/notifications" },
    android: { priority: "high", ttl: 3 * 24 * 60 * 60 * 1000, notification: { channelId: "bookings", tag: String(booking.bookingId || "") } },
  };
}

/** Tells the traveller's phone, if they booked in the app, what became of the booking. */
export async function pushBookingToCustomer(booking) {
  let timer;
  try {
    const app = getAdminApp();
    if (!app || !process.env.DATABASE_URL || !booking?.bookingId) return false;
    const entry = (await entries())[booking.bookingId];
    const message = entry && customerNotice(booking, entry);
    if (!message) return false;
    const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)));
    await Promise.race([getMessaging(app).send(message), late]);
    return true;
  } catch (err) {
    if (GONE.has(err?.code)) {
      const entry = (await entries().catch(() => ({})))[booking.bookingId];
      if (entry) await removeCustomerPhone(entry.token).catch(() => {});
    } else {
      console.error("[customer push]", err?.message || err);
    }
    return false;
  } finally {
    clearTimeout(timer);
  }
}
