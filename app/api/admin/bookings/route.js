import { NextResponse, after } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { parseManualBooking, storeNewBooking } from "../../../lib/server/newBookings";
import { importGetYourGuide } from "../../../lib/server/mailReader";

// Admin panel → "ჯავშნები". Reading and changing bookings goes through
// Firestore directly (bookingsFirestore.js); the rules let no browser create one.
//   POST { action: "create", booking }       a tour or transfer typed in by the admin
//   POST { action: "import-getyourguide" }   add upcoming bookings from GetYourGuide's mails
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
    if (payload.action === "import-getyourguide") return NextResponse.json(await importGetYourGuide());
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    if (!err?.status) console.error("[admin bookings]", err);
    return NextResponse.json({ error: err?.message || "error" }, { status: err?.status || 500 });
  }
}
