import { mayBeSignedIn } from "./authSession";

async function signedInToken() {
  const { auth } = await import("./firebase");
  // Firebase may have only just loaded: wait until it knows who is signed in.
  await auth.authStateReady();
  return (await auth.currentUser?.getIdToken(/* forceRefresh */ true)) || null;
}

/** The booking just made, for the success page: shown at once, checked with the server after. */
const madeKey = (bookingId) => `gt_booking_${bookingId}`;
export function rememberBooking(booking) {
  try {
    sessionStorage.setItem(madeKey(booking.bookingId), JSON.stringify(booking));
  } catch (_) {}
}
export function recallBooking(bookingId) {
  try {
    const booking = JSON.parse(sessionStorage.getItem(madeKey(bookingId)) || "null");
    return booking?.bookingId === bookingId ? booking : null;
  } catch (_) {
    return null;
  }
}

/**
 * The visitor has begun to fill in a booking form: the slow parts of sending
 * it (the bot check) start now, so the button answers at once.
 */
export async function warmBooking() {
  try {
    (await import("./turnstileClient")).warmTurnstile("booking");
  } catch (_) {}
}

/**
 * Submit an online booking via the secure API endpoint.
 * Returns null when it could not be saved; validation errors are thrown.
 */
export async function createBooking(payload) {
  try {
    const [idToken, turnstileToken] = await Promise.all([
      // A coupon only counts for a signed-in user, so only then the server
      // needs to know who is booking; Firebase is not loaded for anyone else.
      payload.couponCode && mayBeSignedIn() ? signedInToken().catch(() => null) : null,
      // Bot check (Cloudflare Turnstile); null when it is not configured.
      import("./turnstileClient").then((m) => m.getTurnstileToken("booking")).catch(() => null),
    ]);
    const headers = { "Content-Type": "application/json" };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch("/api/bookings/create", {
      method: "POST",
      headers,
      body: JSON.stringify(turnstileToken ? { ...payload, turnstileToken } : payload),
    });

    let isValidation = false;
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        bookingId: data.bookingId,
        accessToken: data.accessToken,
        booking: data.booking,
      };
    }
    if (res.status === 400) {
      isValidation = true;
    }
    const err = new Error(data.error || "Booking submission failed");
    if (isValidation) err.isValidation = true;
    if (data.code) err.code = data.code;
    throw err;
  } catch (err) {
    if (err.isValidation) {
      throw err;
    }
    // The server keeps a backup of its own; the browser may not write bookings.
    // The form offers WhatsApp instead.
    console.error("Booking request failed:", err.message);
    return null;
  }
}
