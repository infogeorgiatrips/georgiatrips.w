import { NextResponse, after } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { parseManualBooking, storeNewBooking } from "../../../lib/server/newBookings";
import { readDoc } from "../../../lib/server/serverStore";
import { importGetYourGuide, importNewGetYourGuide } from "../../../lib/server/mailReader";

// Admin panel → "ჯავშნები". Reading and changing bookings goes through
// Firestore directly (bookingsFirestore.js); the rules let no browser create one.
//   POST { action: "create", booking }       a tour or transfer typed in by the admin
//   POST { action: "confirmed", id }         tell the team's phones about a booking just confirmed
//   POST { action: "cancelled", id }         tell the traveller's own phone it was cancelled
//   POST { action: "import-getyourguide" }   add upcoming bookings from GetYourGuide's mails
//                                           (auto: true: only the mails not read yet, as the panel opens)
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });

  const payload = await request.json().catch(() => ({}));
  try {
    if (payload.action === "create") {
      const booking = parseManualBooking(payload.booking, admin.user?.email || "Admin");
      const result = await storeNewBooking(booking);
      if (result === "exists") {
        return NextResponse.json({ error: `ჯავშანი ${booking.bookingId} უკვე არის სიაში.` }, { status: 409 });
      }
      // The rest of the team, on their phones.
      after(async () => (await import("../../../lib/server/pushDevices")).pushNewBooking(booking));
      return NextResponse.json({ bookingId: booking.bookingId, waiting: result === "waiting" });
    }
    if (payload.action === "confirmed") {
      const id = String(payload.id || "");
      if (!id || id.length > 200 || id.includes("/")) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
      const booking = await readDoc("bookings", id);
      if (booking?.status !== "confirmed") return NextResponse.json({ error: "not_confirmed" }, { status: 409 });
      after(async () => {
        await (await import("../../../lib/server/pushDevices")).pushConfirmedBooking(id, booking);
        await (await import("../../../lib/server/customerPush")).pushBookingToCustomer(booking);
      });
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "cancelled") {
      const id = String(payload.id || "");
      if (!id || id.length > 200 || id.includes("/")) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
      const booking = await readDoc("bookings", id);
      if (booking?.status !== "cancelled") return NextResponse.json({ error: "not_cancelled" }, { status: 409 });
      after(async () => (await import("../../../lib/server/customerPush")).pushBookingToCustomer(booking));
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "import-getyourguide" && payload.auto === true) {
      return NextResponse.json({ created: (await importNewGetYourGuide()).created });
    }
    if (payload.action === "import-getyourguide") return NextResponse.json(await importGetYourGuide());
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    if (!err?.status) console.error("[admin bookings]", err);
    return NextResponse.json({ error: err?.message || "error" }, { status: err?.status || 500 });
  }
}
