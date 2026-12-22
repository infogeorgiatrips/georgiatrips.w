import {
  collection,
  addDoc,
  serverTimestamp,
  getDocs,
  getDoc,
  query,
  orderBy,
  where,
  doc,
  updateDoc,
  onSnapshot,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { normalizeBooking, BOOKING_STATUSES } from "./bookingModel";

const BOOKINGS_COLLECTION = "bookings";

/**
 * Submit an online booking via the secure API endpoint.
 * Falls back to direct Firestore write if API is unreachable.
 */
export async function createBooking(payload) {
  try {
    // A coupon only counts for a signed-in user, so the server needs to know
    // who is booking.
    const headers = { "Content-Type": "application/json" };
    try {
      const { auth } = await import("./firebase");
      // Firebase may have only just loaded: wait until it knows who is signed in.
      await auth.authStateReady();
      const token = await auth.currentUser?.getIdToken(/* forceRefresh */ true);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (_) {}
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
    console.warn("API booking failed, attempting fallback:", err.message);

    // Fallback direct write to Firestore (with normalized structure & accessToken)
    try {
      const bId = payload.bookingId || `GT-${Date.now().toString().slice(-6)}`;
      const aToken = payload.accessToken || `sec_${Math.random().toString(36).substring(2, 15)}${Date.now().toString(36)}`;
      const docRef = await addDoc(collection(db, BOOKINGS_COLLECTION), {
        ...payload,
        bookingId: bId,
        accessToken: aToken,
        status: payload.status || BOOKING_STATUSES.PENDING,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { bookingId: bId, accessToken: aToken, id: docRef.id };
    } catch (fsErr) {
      console.error("Critical: failed to save booking to Firestore:", fsErr);
      return null;
    }
  }
}

/**
 * List all bookings for the Admin Panel.
 */
export async function listAllBookingsAdmin() {
  try {
    const q = query(
      collection(db, BOOKINGS_COLLECTION),
      orderBy("createdAt", "desc")
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => normalizeBooking(docSnap.data(), docSnap.id));
  } catch (err) {
    // If createdAt index is building or missing, fetch unsorted and sort locally
    try {
      const snap = await getDocs(collection(db, BOOKINGS_COLLECTION));
      const list = snap.docs.map((docSnap) => normalizeBooking(docSnap.data(), docSnap.id));
      list.sort((a, b) => (b.createdAtMillis || 0) - (a.createdAtMillis || 0));
      return list;
    } catch (innerErr) {
      console.error("Failed to list admin bookings:", innerErr);
      return [];
    }
  }
}

/**
 * Real-time subscription to bookings for the Admin Dashboard.
 */
export function subscribeToBookings(callback) {
  if (!db || typeof window === "undefined") return () => {};

  try {
    const q = query(
      collection(db, BOOKINGS_COLLECTION),
      orderBy("createdAt", "desc")
    );

    // Every listener gets an error handler: without one Firestore logs
    // "Uncaught Error in snapshot listener". `unsubscribe` always points at
    // the listener that is currently open, fallback included.
    const onListenError = (err) => {
      console.warn("Bookings real-time listener stopped:", err?.code || err);
    };
    let unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          normalizeBooking(docSnap.data(), docSnap.id)
        );
        callback(items);
      },
      (err) => {
        // Only a missing index is worth retrying unsorted; permission-denied
        // would fail the same way again.
        if (err?.code !== "failed-precondition") {
          onListenError(err);
          return;
        }
        console.warn("Bookings index missing, falling back to unsorted listener");
        unsubscribe = onSnapshot(
          collection(db, BOOKINGS_COLLECTION),
          (snapshot) => {
            const items = snapshot.docs.map((docSnap) =>
              normalizeBooking(docSnap.data(), docSnap.id)
            );
            items.sort((a, b) => (b.createdAtMillis || 0) - (a.createdAtMillis || 0));
            callback(items);
          },
          onListenError
        );
      }
    );
    return () => unsubscribe();
  } catch (err) {
    console.error("subscribeToBookings error:", err);
    return () => {};
  }
}

/**
 * Admin action: Update booking status with metadata (confirmedAt, cancelledAt, cancellationReason, etc.)
 */
export async function updateBookingStatusAdmin(docId, newStatus, meta = {}) {
  try {
    const bookingRef = doc(db, BOOKINGS_COLLECTION, docId);
    const updatePayload = {
      status: newStatus,
      updatedAt: serverTimestamp(),
    };

    if (newStatus === BOOKING_STATUSES.CONFIRMED) {
      updatePayload["admin.confirmedAt"] = serverTimestamp();
      updatePayload["admin.confirmedBy"] = meta.confirmedBy || "Admin";
    } else if (newStatus === BOOKING_STATUSES.CANCELLED) {
      updatePayload["admin.cancelledAt"] = serverTimestamp();
      updatePayload["admin.cancelledBy"] = meta.cancelledBy || "Admin";
      updatePayload["admin.cancellationReason"] = meta.cancellationReason || "No reason provided";
    } else if (newStatus === BOOKING_STATUSES.COMPLETED) {
      updatePayload["admin.completedAt"] = serverTimestamp();
    }

    await updateDoc(bookingRef, updatePayload);
    return true;
  } catch (err) {
    console.error("updateBookingStatusAdmin error:", err);
    throw err;
  }
}

/**
 * Admin action: permanently delete bookings (Firestore document IDs).
 */
export async function deleteBookingsAdmin(docIds = []) {
  const ids = docIds.filter(Boolean);
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => batch.delete(doc(db, BOOKINGS_COLLECTION, id)));
    await batch.commit();
  }
  return ids.length;
}

/**
 * Admin action: Update internal admin notes on a booking
 */
export async function updateBookingNotesAdmin(docId, notes) {
  try {
    const bookingRef = doc(db, BOOKINGS_COLLECTION, docId);
    await updateDoc(bookingRef, {
      "notes.adminNotes": notes,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.error("updateBookingNotesAdmin error:", err);
    throw err;
  }
}
