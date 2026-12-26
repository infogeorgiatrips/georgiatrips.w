// Tells the team about a new booking the moment it is saved. Until now a
// booking only appeared in the admin panel, so a request made while nobody
// had the panel open waited unanswered while the customer was promised a
// quick WhatsApp confirmation.
//
// Sends a Telegram message when both variables are set (Vercel → Settings →
// Environment Variables), otherwise does nothing:
//   TELEGRAM_BOT_TOKEN  token from @BotFather
//   TELEGRAM_CHAT_ID    chat/group that receives the alerts
// A failure never fails the booking itself.

import { bookingMoney, formatMoney } from "../bookingModel";

const TIMEOUT_MS = 4000;

function line(label, value) {
  return value === undefined || value === null || value === "" ? "" : `${label}: ${value}\n`;
}

function formatMessage(booking) {
  const { customer = {}, trip = {}, pricing = {}, notes = {} } = booking;
  const phoneDigits = String(customer.phone || "").replace(/\D/g, "");
  const currency = pricing.currency || "GEL";
  const price = pricing.discountAmount
    ? `${pricing.totalPrice} ${currency} (${pricing.baseTotalPrice} − ${pricing.discountAmount}, ${pricing.couponCode})`
    : `${pricing.totalPrice} ${currency}`;
  const money = bookingMoney(booking);

  return (
    `🆕 New booking ${booking.bookingId}\n\n` +
    line("Tour", booking.tourTitle) +
    line("Type", `${booking.type}${booking.tourType ? ` · ${booking.tourType}` : ""}${trip.vehicle ? ` · ${trip.vehicle}` : ""}`) +
    line("Date", trip.time ? `${trip.date} ${trip.time}` : trip.date) +
    line("Pickup", trip.pickup) +
    line("Dropoff", trip.dropoff) +
    line("Distance", trip.distanceKm ? `~${trip.distanceKm} km` : "") +
    line("People", trip.totalPeople) +
    line("Price", price) +
    (money.commissionAmount
      ? line(`Commission ${money.commissionPercent}%`, `−${formatMoney(money.commissionAmount, currency)}`) +
        line("We keep", formatMoney(money.netAmount, currency))
      : "") +
    (pricing.clientPriced ? "⚠️ Price sent by the browser — check it\n" : "") +
    (pricing.priceCheck?.status === "mismatch"
      ? `⚠️ Server price: ${pricing.priceCheck.serverPrice ?? "?"} GEL (${(pricing.priceCheck.reasons || []).join(", ")})\n`
      : "") +
    "\n" +
    line("Name", customer.fullName) +
    line("Phone", customer.phone) +
    line("Email", customer.email) +
    line("Contact via", customer.messengerPref) +
    line("Language", customer.language) +
    line("Notes", notes.customerNotes) +
    line("Source", booking.source?.utm_source || booking.source?.source) +
    (phoneDigits ? `\nWhatsApp: https://wa.me/${phoneDigits}` : "")
  );
}

// Sends one plain-text message to the team chat. Also used for WhatsApp alerts.
export async function sendTelegram(text, label = "telegram") {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Telegram rejects anything over 4096 characters outright.
      body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`[${label}] Telegram responded`, res.status);
    return res.ok;
  } catch (err) {
    console.error(`[${label}] failed:`, err?.message || err);
    return false;
  }
}

// `note` goes on top, e.g. when the booking could not be saved as usual.
export async function notifyNewBooking(booking, note = "") {
  return sendTelegram((note ? `${note}\n\n` : "") + formatMessage(booking), "notifyNewBooking");
}
