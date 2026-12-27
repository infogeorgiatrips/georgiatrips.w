// Bookings that do not come from the site's own booking form: typed in by the
// admin (api/admin/bookings) or read from GetYourGuide's e-mails
// (getYourGuide.js). They have the same shape as the site's bookings
// (api/bookings/create), so the admin panel and the status page treat them alike.

import {
  BOOKING_CURRENCIES,
  BOOKING_SOURCES,
  BOOKING_STATUSES,
  generateAccessToken,
  generateBookingId,
  individualTourTitle,
  isValidPhone,
  splitCommission,
} from "../bookingModel";
import { VEHICLES } from "../vehicles";
import { SERVER_TIME, createDoc } from "./serverStore";
import { readBackup, saveBackup } from "./bookingBackup";

const MAX_PEOPLE = 60;
const LANGUAGES = ["ka", "en", "ru", "tr", "ar"];
// GetYourGuide's reference is also the booking's ID, so the same booking is
// never stored twice (typed in by hand and read from the e-mail).
export const GYG_REFERENCE = /^GYG[A-Z0-9]{6,20}$/;

const clip = (value, max) => String(value ?? "").trim().slice(0, max);
const count = (value, min) => Math.min(MAX_PEOPLE, Math.max(min, parseInt(value, 10) || 0));

export function buildBooking({ bookingId, status, type, tourId = "", tourTitle, tourType, customer, trip, pricing, source, notes = {}, by, partner }) {
  const confirmed = status === BOOKING_STATUSES.CONFIRMED;
  return {
    bookingId,
    accessToken: generateAccessToken(),
    status,
    type,
    tourId,
    tourTitle,
    tourSlug: tourId,
    tourType,
    customer: { fullName: "", phone: "", email: "", whatsapp: customer.phone || "", messengerPref: "WhatsApp", country: "", language: "en", ...customer },
    trip: { vehicle: "", ...trip, totalPeople: trip.adults + trip.children },
    pricing: {
      unitPrice: pricing.total,
      baseTotalPrice: pricing.total,
      couponCode: null,
      discountPercent: 0,
      discountAmount: 0,
      totalPrice: pricing.total,
      currency: pricing.currency,
      ...splitCommission(pricing.total, pricing.commissionPercent),
      // Paid on the platform: the customer owes nothing on the day.
      prepaid: Boolean(pricing.prepaid),
      clientPriced: false,
    },
    source: { source, utm_source: source, utm_medium: "", utm_campaign: "", utm_content: "", fbclid: "", landingPage: "" },
    ...(partner ? { partner } : {}),
    meta: { eventId: bookingId },
    notes: { customerNotes: notes.customer || "", adminNotes: notes.admin || "" },
    admin: {
      createdBy: by,
      confirmedAt: confirmed ? SERVER_TIME : null,
      confirmedBy: confirmed ? by : null,
      cancelledAt: null,
      cancelledBy: null,
      cancellationReason: null,
      completedAt: null,
    },
    createdAt: SERVER_TIME,
    createdAtMillis: Date.now(),
    updatedAt: SERVER_TIME,
  };
}

/**
 * Saves a new booking, never over an existing one: "created", "exists", or
 * "waiting" (Firestore is down; kept in Neon until it works, bookingBackup.js).
 */
export async function storeNewBooking(booking) {
  try {
    return (await createDoc("bookings", booking.bookingId, booking)) ? "created" : "exists";
  } catch (err) {
    console.error("[new booking] Firestore did not save it:", err?.message || err);
    if (await readBackup(booking.bookingId)) return "exists";
    if (await saveBackup(booking)) return "waiting";
    throw err;
  }
}

const invalid = (message) => Object.assign(new Error(message), { status: 400 });

/** The admin form's values (ManualBookingForm.js) as a booking; throws what is wrong with them. */
export function parseManualBooking(input, by) {
  const f = input && typeof input === "object" ? input : {};
  const type = f.type === "transfer" ? "transfer" : "tour";
  const date = clip(f.date, 10);
  const time = clip(f.time, 5);
  const name = clip(f.name, 120);
  const phone = clip(f.phone, 32);
  const pickup = clip(f.pickup, 400);
  const dropoff = type === "transfer" ? clip(f.dropoff, 400) : "";
  const total = Number(f.price || 0);
  const commissionPercent = Number(f.commissionPercent || 0);
  const source = Object.hasOwn(BOOKING_SOURCES, f.source) ? f.source : "other";
  const reference = clip(f.reference, 40).toUpperCase();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw invalid("აირჩიეთ თარიღი.");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw invalid("დრო არასწორია (მაგ. 10:00).");
  if (!name) throw invalid("ჩაწერეთ კლიენტის სახელი.");
  if (phone && !isValidPhone(phone)) throw invalid("ტელეფონის ნომერი არასწორია (მაგ. +995 5XX XX XX XX).");
  if (!Number.isFinite(total) || total < 0 || total > 1000000) throw invalid("ფასი არასწორია.");
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) throw invalid("საკომისიო 0-დან 100%-მდე უნდა იყოს.");
  if (type === "transfer" && (!pickup || !dropoff)) throw invalid("ჩაწერეთ, საიდან და სად არის ტრანსფერი.");
  const title = clip(f.tourTitle, 300);
  // The customer's own route: stored as a private tour, titled as such.
  const custom = type === "tour" && f.tourType === "custom";
  if (type === "tour" && !title) throw invalid(custom ? "ჩაწერეთ ტურის მარშრუტი." : "ჩაწერეთ ან აირჩიეთ ტური.");
  const language = LANGUAGES.includes(f.language) ? f.language : "en";

  return buildBooking({
    bookingId: source === "getyourguide" && GYG_REFERENCE.test(reference) ? reference : generateBookingId(),
    status: f.status === BOOKING_STATUSES.PENDING ? BOOKING_STATUSES.PENDING : BOOKING_STATUSES.CONFIRMED,
    type,
    tourId: type === "tour" && !custom ? clip(f.tourId, 200) : "",
    tourTitle: type === "transfer" ? `Transfer: ${pickup.slice(0, 80)} → ${dropoff.slice(0, 80)}` : custom ? individualTourTitle(title, language) : title,
    tourType: type === "transfer" || custom || f.tourType === "private" ? "private" : "group",
    customer: { fullName: name, phone, whatsapp: phone, email: clip(f.email, 160), language },
    trip: {
      date,
      time,
      adults: count(f.adults, 1),
      children: count(f.children, 0),
      pickup,
      dropoff,
      vehicle: Object.hasOwn(VEHICLES, f.vehicle) ? f.vehicle : "",
    },
    pricing: {
      total: Math.round(total * 100) / 100,
      currency: Object.hasOwn(BOOKING_CURRENCIES, f.currency) ? f.currency : "GEL",
      commissionPercent,
      prepaid: f.prepaid === true,
    },
    source,
    notes: { customer: clip(f.customerNotes, 1500), admin: clip(f.adminNotes, 1500) },
    partner: reference ? { name: source, reference } : null,
    by,
  });
}
