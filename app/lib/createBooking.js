import { mayBeSignedIn } from "./authSession";

/**
 * Submit an online booking via the secure API endpoint.
 * Returns null when it could not be saved; validation errors are thrown.
 */
export async function createBooking(payload) {
  try {
    // A coupon only counts for a signed-in user, so the server needs to know
    // who is booking. A visitor without a session sends the form at once.
    const headers = { "Content-Type": "application/json" };
    if (mayBeSignedIn()) {
      try {
        const { auth } = await import("./firebase");
        // Firebase may have only just loaded: wait until it knows who is signed in.
        await auth.authStateReady();
        const token = await auth.currentUser?.getIdToken(/* forceRefresh */ true);
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch (_) {}
    }
    // Bot check (Cloudflare Turnstile); null when it is not configured.
    let turnstileToken = null;
    try {
      const { getTurnstileToken } = await import("./turnstileClient");
      turnstileToken = await getTurnstileToken("booking");
    } catch (_) {}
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
