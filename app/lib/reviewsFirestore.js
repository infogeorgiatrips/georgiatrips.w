import {
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";

const SITE_REVIEWS_COLLECTION = "reviews";

/** All site-wide reviews straight from Firestore; throws when the read fails. */
export async function fetchReviews() {
  const snap = await getDocs(collection(db, SITE_REVIEWS_COLLECTION));
  return snap.docs
    .map((d) => ({
      id: d.id,
      ...d.data(),
    }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
}

/**
 * List all site-wide reviews from Firestore for Admin and Home.
 */
export async function listReviews() {
  try {
    return await fetchReviews();
  } catch (err) {
    console.warn("Could not load reviews:", err);
    return [];
  }
}

/**
 * Create a new review in Firestore.
 */
export async function createReview(data) {
  try {
    const docRef = await addDoc(collection(db, SITE_REVIEWS_COLLECTION), {
      ...data,
      rating: Number(data.rating) || 5,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    console.error("Failed to create review:", err);
    throw err;
  }
}

/**
 * Update an existing review in Firestore.
 */
export async function updateReview(id, data) {
  try {
    const ref = doc(db, SITE_REVIEWS_COLLECTION, id);
    // Partial updates (e.g. { approved }) must not reset the rating.
    await updateDoc(ref, {
      ...data,
      ...(data.rating !== undefined ? { rating: Number(data.rating) || 5 } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.error("Failed to update review:", err);
    throw err;
  }
}

/**
 * Delete a review from Firestore.
 */
export async function deleteReview(id) {
  try {
    const ref = doc(db, SITE_REVIEWS_COLLECTION, id);
    await deleteDoc(ref);
  } catch (err) {
    console.error("Failed to delete review:", err);
    throw err;
  }
}
