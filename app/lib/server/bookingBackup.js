// A second place for a booking when Firestore cannot take it (its free daily
// quota is used up, or it is down): the Neon database the inbox lives in.
// /api/bookings/create saves here, /api/bookings/status can read it, and the
// half-hourly job (/api/cron/manager-window) moves it into Firestore once
// that works again, so it appears in the admin panel like any other booking.

import { SERVER_TIME, createDoc } from "./serverStore";
import { recordCouponUsage } from "./couponUsage";
import { deleteBookingBackup, getBookingBackup, listBookingBackups, putBookingBackup } from "./inboxStore";

const configured = () => Boolean(process.env.DATABASE_URL);

/** Keeps the booking in Neon. True when it is safely stored. */
export async function saveBackup(booking, coupon = null) {
  if (!configured()) return false;
  try {
    // createdAt / updatedAt are server-time markers, which JSON drops; the
    // restore sets them from createdAtMillis.
    await putBookingBackup(booking.bookingId, { booking, coupon });
    return true;
  } catch (err) {
    console.error("[booking backup] could not save:", err?.message || err);
    return false;
  }
}

/** The booking waiting in Neon, or null. */
export async function readBackup(bookingId) {
  if (!configured()) return null;
  try {
    const row = await getBookingBackup(bookingId);
    return row ? { id: bookingId, ...row.booking } : null;
  } catch (err) {
    console.error("[booking backup] could not read:", err?.message || err);
    return null;
  }
}

/** Moves waiting bookings into Firestore; those it refuses stay for next time. */
export async function restoreBackups() {
  if (!configured()) return { restored: 0, waiting: 0 };
  const rows = await listBookingBackups();
  let restored = 0;
  for (const { id, data } of rows) {
    try {
      // Never overwrites: a write that timed out may have arrived after all.
      const created = await createDoc("bookings", id, {
        ...data.booking,
        createdAt: new Date(data.booking.createdAtMillis),
        updatedAt: SERVER_TIME,
      });
      if (created && data.coupon) await recordCouponUsage({ ...data.coupon, bookingId: id });
      await deleteBookingBackup(id);
      restored += 1;
    } catch (err) {
      console.error("[booking backup] could not restore yet:", err?.message || err);
    }
  }
  return { restored, waiting: rows.length - restored };
}
