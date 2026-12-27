// Firestore access for API routes that handle customer data (bookings and
// coupon-use records). With the Admin SDK configured (FIREBASE_ADMIN_CLIENT_EMAIL
// and FIREBASE_ADMIN_PRIVATE_KEY on Vercel) these reads and writes bypass the
// security rules, so firestore.rules can keep the collections closed to the
// public. Without it, the routes fall back to the browser SDK, which only works
// while the rules are still open.

import { FieldValue } from "firebase-admin/firestore";
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { db as clientDb } from "../firebase";
import { getAdminDb } from "./adminAuth";

// Placeholder for "the server's time", swapped for the right sentinel on write.
export const SERVER_TIME = Symbol("serverTime");

let warned = false;
function admin() {
  const firestore = getAdminDb();
  if (!firestore && !warned) {
    warned = true;
    console.warn("[serverStore] Firebase Admin SDK is not configured; using the public SDK. Closed Firestore rules will reject these writes.");
  }
  return firestore;
}

function withTimestamps(value, sentinel) {
  if (value === SERVER_TIME) return sentinel();
  if (Array.isArray(value)) return value.map((v) => withTimestamps(v, sentinel));
  if (value && typeof value === "object" && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withTimestamps(v, sentinel)]));
  }
  return value;
}

// With the daily quota used up, the Admin SDK does not fail: it keeps retrying
// for a minute or more, while the customer waits and the function runs out of
// time before anyone hears about the booking. So every call gets a time limit,
// and after a failure of that kind the next calls fail at once for a while.
const LIMIT_MS = { read: 4000, write: 8000 };
const DOWN_MS = 30 * 1000;
const downUntil = { read: 0, write: 0 };

export class StoreUnavailableError extends Error {
  constructor(kind) {
    super(`Firestore ${kind} unavailable`);
    this.code = "store-unavailable";
  }
}

const quotaExceeded = (err) => err?.code === 8 || err?.code === "resource-exhausted";

async function bounded(kind, run, limitMs = LIMIT_MS[kind]) {
  if (Date.now() < downUntil[kind]) throw new StoreUnavailableError(kind);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new StoreUnavailableError(kind)), limitMs);
  });
  try {
    return await Promise.race([run(), timeout]);
  } catch (err) {
    if (err instanceof StoreUnavailableError || quotaExceeded(err)) {
      downUntil[kind] = Date.now() + DOWN_MS;
      console.error(`[serverStore] ${err.message}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Tests only.
export function __resetStoreHealth() {
  downUntil.read = 0;
  downUntil.write = 0;
}

/** The document's data, or null when it does not exist. */
export function readDoc(collectionName, id) {
  return bounded("read", async () => {
    const firestore = admin();
    if (firestore) {
      const snap = await firestore.collection(collectionName).doc(id).get();
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    }
    const snap = await getDoc(doc(clientDb, collectionName, id));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  });
}

export function writeDoc(collectionName, id, data, { merge = false } = {}) {
  return bounded("write", async () => {
    const firestore = admin();
    if (firestore) {
      const payload = withTimestamps(data, () => FieldValue.serverTimestamp());
      await firestore.collection(collectionName).doc(id).set(payload, { merge });
      return;
    }
    await setDoc(doc(clientDb, collectionName, id), withTimestamps(data, serverTimestamp), { merge });
  });
}

/**
 * Creates a document; false (and nothing changed) when it already exists. Admin SDK only.
 * `limitMs`: a shorter time limit, where a customer is waiting.
 */
export function createDoc(collectionName, id, data, { limitMs } = {}) {
  return bounded("write", async () => {
    const firestore = admin();
    if (!firestore) throw new Error("Firebase Admin SDK is not configured");
    try {
      await firestore.collection(collectionName).doc(id).create(withTimestamps(data, () => FieldValue.serverTimestamp()));
      return true;
    } catch (err) {
      if (err?.code === 6) return false; // ALREADY_EXISTS
      throw err;
    }
  }, limitMs);
}

/** First document whose `field` equals `value`, or null. */
export function findOne(collectionName, field, value) {
  return bounded("read", async () => {
    const firestore = admin();
    if (firestore) {
      const snap = await firestore.collection(collectionName).where(field, "==", value).limit(1).get();
      return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
    }
    const snap = await getDocs(query(collection(clientDb, collectionName), where(field, "==", value), limit(1)));
    return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
  });
}

/** Number of documents whose `field` equals `value`. */
export function countWhere(collectionName, field, value) {
  return bounded("read", async () => {
    const firestore = admin();
    if (firestore) {
      const snap = await firestore.collection(collectionName).where(field, "==", value).count().get();
      return snap.data().count || 0;
    }
    const snap = await getCountFromServer(query(collection(clientDb, collectionName), where(field, "==", value)));
    return snap.data().count || 0;
  });
}
