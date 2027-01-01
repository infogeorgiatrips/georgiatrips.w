import { NextResponse } from "next/server";
import { registerBookingPhone, removeCustomerPhone, sameSecret } from "../../../lib/server/customerPush";
import { validToken } from "../../../lib/server/pushDevices";
import { readDoc } from "../../../lib/server/serverStore";
import { readBackup } from "../../../lib/server/bookingBackup";
import { isCrossSiteRequest, logSecurityEvent } from "../../../lib/security";

// The Android app: news about a booking on the phone that made it.
//   POST { token, lang, bookings: [{ id, accessToken }] }   tell this phone
//   POST { token, off: true }                               stop telling it
// A booking's access token is the proof: only the phone that booked has it.
export const dynamic = "force-dynamic";

const BOOKING_ID = /^[A-Z0-9][A-Z0-9-]{3,39}$/;
const answer = (status, body) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (isCrossSiteRequest(request)) return answer(403, { error: "forbidden" });
  const { token, lang, off, bookings } = (await request.json().catch(() => null)) || {};
  if (!validToken(token)) return answer(400, { error: "invalid_token" });
  try {
    if (off === true) {
      await removeCustomerPhone(token);
      return answer(200, { registered: [] });
    }
    const asked = (Array.isArray(bookings) ? bookings : []).filter((item) => BOOKING_ID.test(item?.id || "") && typeof item.accessToken === "string").slice(0, 5);
    if (!asked.length) return answer(400, { error: "no_bookings" });
    const registered = [];
    for (const { id, accessToken } of asked) {
      const booking = (await readDoc("bookings", id).catch(() => null)) || (await readBackup(id).catch(() => null));
      if (!sameSecret(accessToken, booking?.accessToken)) {
        logSecurityEvent("booking_notify_miss", request, { exists: Boolean(booking) });
        continue;
      }
      await registerBookingPhone(id, token, lang);
      registered.push(id);
    }
    return answer(200, { registered });
  } catch (err) {
    console.error("[api/app/notify]", err?.message || err);
    return answer(503, { error: "unavailable" });
  }
}
