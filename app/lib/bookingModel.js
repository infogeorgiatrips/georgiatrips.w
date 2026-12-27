// GeorgiaTrips — Booking Data Model & Utility Helpers

export const BOOKING_STATUSES = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
};

export const STATUS_CONFIG = {
  pending: {
    labelKa: "მოლოდინში",
    labelEn: "Pending Confirmation",
    labelRu: "В ожидании",
    labelTr: "Onay Bekliyor",
    labelAr: "قيد الانتظار",
    color: "#eab308", // Amber
    bgColor: "rgba(234, 179, 8, 0.12)",
    borderColor: "rgba(234, 179, 8, 0.35)",
    icon: "⏳",
  },
  confirmed: {
    labelKa: "დადასტურებულია",
    labelEn: "Confirmed",
    labelRu: "Подтверждено",
    labelTr: "Onaylandı",
    labelAr: "تم التأكيد",
    color: "#10b981", // Emerald green
    bgColor: "rgba(16, 185, 129, 0.12)",
    borderColor: "rgba(16, 185, 129, 0.35)",
    icon: "✅",
  },
  cancelled: {
    labelKa: "გაუქმებულია",
    labelEn: "Cancelled",
    labelRu: "Отменено",
    labelTr: "İptal Edildi",
    labelAr: "ملغي",
    color: "#ef4444", // Red
    bgColor: "rgba(239, 68, 68, 0.12)",
    borderColor: "rgba(239, 68, 68, 0.35)",
    icon: "❌",
  },
  completed: {
    labelKa: "დასრულებულია",
    labelEn: "Completed",
    labelRu: "Завершено",
    labelTr: "Tamamlandı",
    labelAr: "مكتمل",
    color: "#3b82f6", // Blue
    bgColor: "rgba(59, 130, 246, 0.12)",
    borderColor: "rgba(59, 130, 246, 0.35)",
    icon: "🎉",
  },
};

// ── Where a booking came from, and what is left of its price ─────────

export const BOOKING_CURRENCIES = { GEL: "₾", USD: "$", EUR: "€", GBP: "£" };

// Share of the price GetYourGuide keeps, in percent.
export const GETYOURGUIDE_COMMISSION = 30;

// Sources the admin can pick for a booking added by hand. `platform`: the
// customer pays there, and it may keep a commission.
export const BOOKING_SOURCES = {
  phone: { label: "ტელეფონი" },
  whatsapp: { label: "WhatsApp" },
  facebook: { label: "Facebook / Messenger" },
  instagram: { label: "Instagram" },
  email: { label: "E-mail" },
  office: { label: "ადგილზე / ნაცნობი" },
  partner: { label: "პარტნიორი / სასტუმრო" },
  getyourguide: { label: "GetYourGuide", platform: true, commission: GETYOURGUIDE_COMMISSION },
  viator: { label: "Viator", platform: true },
  tripadvisor: { label: "Tripadvisor", platform: true },
  bookingcom: { label: "Booking.com", platform: true },
  other: { label: "სხვა" },
};

// A tour put together for one customer, not one of the site's: its title.
const INDIVIDUAL_TOUR = { ka: "ინდივიდუალური ტური", en: "Individual tour", ru: "Индивидуальный тур", tr: "Özel tur", ar: "جولة خاصة" };
export const individualTourTitle = (route, lang) => `${INDIVIDUAL_TOUR[lang] || INDIVIDUAL_TOUR.en}: ${route}`;

const cents = (value) => Math.round((Number(value) || 0) * 100) / 100;

/** What the platform keeps of `total` and what is left for us. */
export function splitCommission(total, percent) {
  const share = Math.min(100, Math.max(0, Number(percent) || 0));
  const commissionAmount = cents((cents(total) * share) / 100);
  return { commissionPercent: share, commissionAmount, netAmount: cents(cents(total) - commissionAmount) };
}

/** "₾250", "$110", "$77.50" */
export function formatMoney(amount, currency = "GEL") {
  const value = cents(amount).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const symbol = BOOKING_CURRENCIES[currency];
  return symbol ? `${symbol}${value}` : `${value} ${currency}`;
}

/** A booking's price, commission and what is left, in the booking's own currency. */
export function bookingMoney(booking) {
  const pricing = booking?.pricing || {};
  const total = Number(pricing.totalPrice) || Number(booking?.price) || 0;
  return { total, currency: pricing.currency || "GEL", ...splitCommission(total, pricing.commissionPercent) };
}

export function getStatusLabel(status, lang = "ka") {
  const conf = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
  if (lang === "en") return conf.labelEn;
  if (lang === "ru") return conf.labelRu;
  if (lang === "tr") return conf.labelTr;
  if (lang === "ar") return conf.labelAr;
  return conf.labelKa;
}

/**
 * Generate human-readable booking ID: GT-YYMMDD-XXXX (e.g. GT-260904-A7B2)
 */
export function generateBookingId() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");

  return `GT-${yy}${mm}${dd}-${randomChars("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 4)}`;
}

// Crypto-backed when available (browsers, Node 19+). The ID is also the
// Firestore document ID, so a guessable or colliding value matters.
function randomChars(chars, length) {
  const values = new Uint32Array(length);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(values);
  else for (let i = 0; i < length; i++) values[i] = Math.floor(Math.random() * 2 ** 32);
  let out = "";
  for (let i = 0; i < length; i++) out += chars.charAt(values[i] % chars.length);
  return out;
}

/**
 * Generate a random cryptographically secure token for booking status verification
 */
export function generateAccessToken() {
  return `sec_${randomChars("abcdefghijklmnopqrstuvwxyz0123456789", 24)}`;
}

/**
 * Validate phone number (Georgia or international standard, 7-16 digits)
 */
export function isValidPhone(phone) {
  if (!phone || typeof phone !== "string") return false;
  const clean = phone.trim();
  const digits = clean.replace(/\D/g, "");
  // Must have between 7 and 16 digits
  if (digits.length < 7 || digits.length > 16) return false;
  // Reject repetitive dummy numbers like 0000000, 11111111
  if (/^(\d)\1+$/.test(digits)) return false;
  return true;
}

/**
 * Normalize booking doc structure (ensures backwards compatibility with legacy flat bookings)
 */
export function normalizeBooking(raw = {}, id = "") {
  const bId = raw.bookingId || id || raw.id || "";
  const status = raw.status || BOOKING_STATUSES.PENDING;

  // Extract customer info
  const customer = raw.customer || {
    fullName: raw.name || "",
    phone: raw.phone || "",
    email: raw.email || "",
    whatsapp: raw.phone || "",
    messengerPref: raw.channel || "WhatsApp",
    country: raw.country || "Georgia",
    language: raw.language || "ka",
  };

  // Extract trip info
  const trip = raw.trip || {
    date: raw.date || "",
    adults: Number(raw.people) || 1,
    children: 0,
    totalPeople: Number(raw.people) || 1,
  };

  // Extract pricing info
  const pricing = raw.pricing || {
    unitPrice: raw.originalPrice ? Math.round(raw.originalPrice / (raw.people || 1)) : raw.price || 0,
    baseTotalPrice: raw.originalPrice || raw.price || 0,
    couponCode: raw.couponCode || null,
    discountAmount: raw.discountAmount || 0,
    totalPrice: raw.price || 0,
    currency: raw.currency || "GEL",
  };

  // Extract source / marketing info
  const source = raw.source || {
    source: "website",
    utm_source: raw.utm_source || "",
    utm_medium: raw.utm_medium || "",
    utm_campaign: raw.utm_campaign || "",
    utm_content: raw.utm_content || "",
    fbclid: raw.fbclid || "",
    landingPage: raw.landingPage || "",
  };

  const admin = raw.admin || {
    confirmedAt: raw.confirmedAt || null,
    confirmedBy: raw.confirmedBy || null,
    cancelledAt: raw.cancelledAt || null,
    cancelledBy: raw.cancelledBy || null,
    cancellationReason: raw.cancellationReason || null,
    completedAt: raw.completedAt || null,
    notes: raw.adminNotes || "",
  };

  return {
    ...raw,
    id: id || bId,
    bookingId: bId,
    status,
    type: raw.type || "tour",
    tourId: raw.tourId || "",
    tourTitle: raw.tourTitle || "ტური",
    tourType: raw.tourType || "group",
    customer,
    trip,
    pricing,
    source,
    admin,
    notes: typeof raw.notes === "object" ? raw.notes : { customerNotes: raw.notes || "", adminNotes: raw.adminNotes || "" },
    createdAt: raw.createdAt || null,
    createdAtMillis: raw.createdAtMillis || (raw.createdAt?.toMillis ? raw.createdAt.toMillis() : Date.now()),
    accessToken: raw.accessToken || "",
  };
}
