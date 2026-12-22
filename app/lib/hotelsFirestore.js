import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "./firebase";

const COLLECTION = "hotels";

let cachedHotels = null;
let cachedHotelsTime = 0;
const HOTELS_CACHE_TTL = 5 * 60 * 1000;

/** All hotels straight from Firestore; throws when the read fails. */
export async function fetchHotels() {
  const snapshot = await getDocs(collection(db, COLLECTION));
  return sortHotels(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
}

/** Normalized, featured ones first. Shared with the server reads (server/publicReads.js). */
export function sortHotels(list) {
  return list
    .map(normalizeHotel)
    .sort(
      (a, b) =>
        Number(b.isFeatured) - Number(a.isFeatured) ||
        (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
}

export async function listHotels(forceRefresh = false) {
  if (!forceRefresh && cachedHotels && Date.now() - cachedHotelsTime < HOTELS_CACHE_TTL) {
    return cachedHotels;
  }
  try {
    const list = await fetchHotels();
    cachedHotels = list;
    cachedHotelsTime = Date.now();
    return list;
  } catch (err) {
    console.warn("Could not load hotels:", err);
    return cachedHotels || [];
  }
}

export async function createHotel(data) {
  const ref = await addDoc(collection(db, COLLECTION), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  cachedHotels = null;
  return ref.id;
}

export async function updateHotel(id, data) {
  await updateDoc(doc(db, COLLECTION, id), { ...data, updatedAt: serverTimestamp() });
  cachedHotels = null;
}

export async function deleteHotel(id) {
  await deleteDoc(doc(db, COLLECTION, id));
  cachedHotels = null;
}

// ლინკს ვასწორებთ — თუ პროტოკოლი არ არის, ვამატებთ https://-ს
export function normalizeBookingUrl(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw.replace(/^\/+/, "")}`;
}

import { extractImageUrl } from "./toursFirestore";

export function normalizeHotel(hotel) {
  if (!hotel) return null;
  const gallery = Array.isArray(hotel.gallery)
    ? hotel.gallery.map(extractImageUrl).filter(Boolean).slice(0, 2)
    : [];
  const mainImg = extractImageUrl(hotel.img || hotel.image) || gallery[0] || "/hero.webp";
  const rating = Number(hotel.rating);
  const name = hotel.name || hotel.title || "";
  const desc = hotel.desc || hotel.description || "";
  return {
    ...hotel,
    id: hotel.id,
    name,
    desc,
    city: hotel.city || "",
    priceFrom:
      typeof hotel.priceFrom === "string"
        ? hotel.priceFrom
        : hotel.priceFrom != null
        ? String(hotel.priceFrom)
        : "",
    rating: Number.isFinite(rating) && rating > 0 ? Math.min(rating, 10) : null,
    bookingUrl: normalizeBookingUrl(hotel.bookingUrl || hotel.url || hotel.link),
    gallery: gallery.length > 0 ? gallery : [mainImg],
    img: mainImg,
    isFeatured: Boolean(hotel.isFeatured),
    priceLabel: hotel.priceLabel,
    buttonText: hotel.buttonText,
  };
}
