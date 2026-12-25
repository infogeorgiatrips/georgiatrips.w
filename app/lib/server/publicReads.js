// Server reads of the content the site shows: tours, places, hotels, reviews,
// posts and public settings. With the Admin SDK (Vercel) they do not depend on
// firestore.rules, so the rules can close these collections to anonymous
// callers: a bot reading a whole collection in a loop would otherwise use up
// Firestore's free daily reads in minutes. Without Admin credentials (local
// development) the public SDK is used, which works only while the rules allow it;
// `next dev` shows sample content instead (devSamples.js), and so does
// `npm run build:sample`, which checks a production build without credentials.
//
// Every function throws when the read fails, so callers never cache an empty
// list in place of the real one.
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { getAdminDb } from "./adminAuth";
import { newestFirst } from "../toursFirestore";
import { sortPlaces } from "../placesFirestore";
import { sortHotels } from "../hotelsFirestore";
import { postSummary } from "../postsFirestore";
import { normalizeSiteEffects } from "../siteEffects";
import { normalizeCustomPlaces } from "../transfers/customPlaces";

// With the daily quota used up the Admin SDK retries for a minute or more
// instead of failing; a page must not wait for that.
const READ_TIMEOUT_MS = 15000;

async function bounded(what, run) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Firestore read timed out: ${what}`)), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Vercel sets VERCEL on every build, so sample content can never be deployed.
const SAMPLES_ALLOWED =
  process.env.NODE_ENV === "development" || (process.env.SAMPLE_CONTENT === "1" && !process.env.VERCEL);

// Sample documents of a collection where they are allowed and there are no
// credentials, else null.
async function devSamples(name) {
  if (SAMPLES_ALLOWED && !getAdminDb()) {
    const { SAMPLES } = await import("./devSamples");
    return SAMPLES[name] || [];
  }
  return null;
}

const withId = (snap) => ({ id: snap.id, ...snap.data() });

/** One document with its id, or null. */
export function readPublicDoc(name, id) {
  return bounded(`${name}/${id}`, async () => {
    const samples = await devSamples(name);
    if (samples) return samples.find((item) => item.id === id) || null;
    const admin = getAdminDb();
    if (admin) {
      const snap = await admin.collection(name).doc(id).get();
      return snap.exists ? withId(snap) : null;
    }
    const snap = await getDoc(doc(db, name, id));
    return snap.exists() ? withId(snap) : null;
  });
}

/** The first document whose `field` equals `value`, or null. */
export function findPublicDoc(name, field, value) {
  return bounded(`${name}?${field}`, async () => {
    const samples = await devSamples(name);
    if (samples) return samples.find((item) => item[field] === value) || null;
    const admin = getAdminDb();
    const snap = admin
      ? await admin.collection(name).where(field, "==", value).limit(1).get()
      : await getDocs(query(collection(db, name), where(field, "==", value), limit(1)));
    return snap.docs[0] ? withId(snap.docs[0]) : null;
  });
}

function readAll(name) {
  return bounded(name, async () => {
    const samples = await devSamples(name);
    if (samples) return samples;
    const admin = getAdminDb();
    const snap = admin ? await admin.collection(name).get() : await getDocs(collection(db, name));
    return snap.docs.map(withId);
  });
}

export const readTours = async () => newestFirst(await readAll("tours"));
export const readPlaces = async () => sortPlaces(await readAll("places"));
export const readHotels = async () => sortHotels(await readAll("hotels"));
export const readReviews = async () => newestFirst(await readAll("reviews"));

/** The newest `max` community posts, as feed summaries. */
export function readPostSummaries(max) {
  return bounded("posts", async () => {
    const samples = await devSamples("posts");
    if (samples) return samples.slice(0, max);
    const admin = getAdminDb();
    const snap = admin
      ? await admin.collection("posts").orderBy("createdAt", "desc").limit(max).get()
      : await getDocs(query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(max)));
    return snap.docs.map((d) => postSummary(d.id, d.data()));
  });
}

export const readSiteEffects = async () => normalizeSiteEffects(await readPublicDoc("settings", "site_effects"));

export const readCustomTransferPlaces = async () =>
  normalizeCustomPlaces((await readPublicDoc("settings", "transfer_places"))?.places || []);
