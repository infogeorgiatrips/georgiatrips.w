import { unstable_cache } from "next/cache";
import { listFirestoreTours, isTourActive } from "../toursFirestore";
import { ALL_TOURS as staticTours } from "../toursData";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { fetchAllPlaces, normalizePlace } from "../placesFirestore";
import { listPostSummaries } from "../postsFirestore";
import { fetchHotels } from "../hotelsFirestore";
import { findBySlugOrId, getContentSlug } from "../slugs";
import { itemCacheTag } from "../cacheTags";
import { fetchReviews } from "../reviewsFirestore";
import { getCustomTransferPlaces } from "../transfers/customPlacesFirestore";
import { getTransferPrices, normalizeTransferPrices, setTransferPrices } from "../transfers/seasonalPrices";
import { getAdminDb } from "./adminAuth";
import { correctPlace, correctTour } from "../content/textFixes";

// settings/transfer_prices: the seasonal route prices (admin → ტრანსფერის
// ფასები). Read with the Admin SDK when configured, else the public SDK (the
// rules let anyone read it: these are the prices the site shows anyway).
async function readTransferPrices() {
  const adminDb = getAdminDb();
  if (adminDb) {
    const snap = await adminDb.doc("settings/transfer_prices").get();
    return snap.exists ? snap.data() : null;
  }
  const snap = await getDoc(doc(db, "settings", "transfer_prices"));
  return snap.exists() ? snap.data() : null;
}

/**
 * Recursively converts Firestore Timestamp instances, Dates, and non-plain objects
 * into plain JSON serializable primitives so they safely cross the Server -> Client Component boundary.
 */
export function serializeForClient(data) {
  if (data === null || data === undefined) return data;
  if (typeof data !== "object") return data;

  // Handle Firestore Timestamp
  if (typeof data.toMillis === "function") {
    return data.toMillis();
  }
  // Handle Date
  if (data instanceof Date) {
    return data.toISOString();
  }
  // Handle Array
  if (Array.isArray(data)) {
    return data.map(serializeForClient);
  }

  // Handle Object
  const plain = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value && typeof value === "object" && typeof value.toMillis === "function") {
      plain[key] = value.toMillis();
    } else if (value instanceof Date) {
      plain[key] = value.toISOString();
    } else {
      plain[key] = serializeForClient(value);
    }
  }
  return plain;
}

// What a page reads decides which admin saves rebuild it: unstable_cache
// tags are attached to every page that used the cached data. Saving one place
// used to rebuild every page that read the full "places" list — all ~545
// place pages, ~120 tour pages and the posts — so detail pages now read:
//   - their own item from a per-item cache (tag `places-item:<slug>`), which
//     the save refreshes together with that page;
//   - the lists for their "similar"/"tours here" blocks from separate copies
//     (tags `places-related` / `tours-related`), refreshed only when an item
//     is deleted or switched off (so no link points at a 404) or on deploy.
// The full lists (tags `places` / `tours`) stay for catalogs, the homepage,
// landing pages, the sitemap and the proxy's content index.

// New deployment, new cache entries: a deploy re-reads Firestore once instead
// of reusing data an earlier deployment cached without a time limit.
const DEPLOY_KEY = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local";

// Errors are thrown, never cached: with no timed refresh, an empty list stored
// after one failed Firestore read would stay on the site until the next save.
async function loadActiveTours() {
  const fsTours = await listFirestoreTours();
  if (Array.isArray(fsTours) && fsTours.length > 0) {
    return serializeForClient(fsTours.filter(isTourActive));
  }
  return serializeForClient(staticTours);
}

async function loadPlaces() {
  return serializeForClient(await fetchAllPlaces());
}

// A failed read must not be cached: the empty list would stay until the next
// admin save. The error is thrown inside the cache and becomes [] out here.
function orEmptyOnError(name, load) {
  return async () => {
    try {
      return await load();
    } catch (err) {
      console.error(`[${name}] Error:`, err?.message || err);
      return [];
    }
  };
}

// Corrections run on what the cache returns, so they need no new Firestore read.
function corrected(load, correct) {
  return async () => (await load()).map(correct);
}

/**
 * All active tours (`active: false` ones are left out), for catalogs and
 * listings. Refreshed by every tour save (tag 'tours').
 */
export const getCachedTours = corrected(unstable_cache(loadActiveTours, ["all-tours-cache", DEPLOY_KEY], {
  revalidate: false,
  tags: ["tours"],
}), correctTour);

/** All places, for catalogs and listings. Refreshed by every place save (tag 'places'). */
export const getCachedPlaces = corrected(unstable_cache(loadPlaces, ["all-places-cache", DEPLOY_KEY], {
  revalidate: false,
  tags: ["places"],
}), correctPlace);

/**
 * The same lists for the related-items blocks of detail pages (similar places,
 * tours that stop here, similar tours). Not refreshed by an edit: a card there
 * may show an old title or photo until the next deploy or deletion.
 */
export const getCachedToursForRelated = corrected(unstable_cache(loadActiveTours, ["related-tours-cache", DEPLOY_KEY], {
  revalidate: false,
  tags: ["tours-related"],
}), correctTour);

export const getCachedPlacesForRelated = corrected(unstable_cache(loadPlaces, ["related-places-cache", DEPLOY_KEY], {
  revalidate: false,
  tags: ["places-related"],
}), correctPlace);

// Thrown (never returned) for a missing item: unstable_cache does not store
// thrown results, so an item that appears later is not stuck as "not found".
const ITEM_NOT_FOUND = "ITEM_NOT_FOUND";

function decodeParam(param) {
  try {
    return decodeURIComponent(String(param || ""));
  } catch (_) {
    return String(param || "");
  }
}

// Normally one document read: `knownId` comes from the cached list. Otherwise
// the slug field, then the Firestore ID (old links), and only then the full
// list, for an item newer than the cached one whose slug is derived from its
// title. (17 places have no slug field; reading the whole collection for each
// of them cost every build about 2,000 Firestore reads.)
async function findItem(collectionName, key, loadAll, knownId) {
  if (knownId) {
    const known = await getDoc(doc(db, collectionName, knownId));
    if (known.exists()) {
      const item = { id: known.id, ...known.data() };
      if (item.id === key || getContentSlug(item) === key) return item;
    }
  }
  const snap = await getDocs(query(collection(db, collectionName), where("slug", "==", key), limit(1)));
  if (snap.docs[0]) return { id: snap.docs[0].id, ...snap.docs[0].data() };
  if (!key.includes("/")) {
    const byId = await getDoc(doc(db, collectionName, key));
    if (byId.exists()) return { id: byId.id, ...byId.data() };
  }
  return findBySlugOrId(await loadAll(), key).item;
}

// Looked up outside the item's own cache: inside it, Next skips the list's
// cache and would read the whole collection again.
async function knownItemId(key, loadCachedList) {
  try {
    return findBySlugOrId(await loadCachedList(), key).item?.id;
  } catch {
    return undefined;
  }
}

const cachedTourItem = (key, knownId) =>
  unstable_cache(
    async () => {
      let tour = await findItem("tours", key, listFirestoreTours, knownId);
      tour ??= findBySlugOrId(staticTours, key).item;
      if (!isTourActive(tour)) throw new Error(ITEM_NOT_FOUND);
      return serializeForClient(tour);
    },
    ["tour-item", key, DEPLOY_KEY],
    { revalidate: false, tags: [itemCacheTag("tours", key)] }
  )();

const cachedPlaceItem = (key, knownId) =>
  unstable_cache(
    async () => {
      const place = await findItem("places", key, fetchAllPlaces, knownId);
      if (!place) throw new Error(ITEM_NOT_FOUND);
      return serializeForClient(normalizePlace(place));
    },
    ["place-item", key, DEPLOY_KEY],
    { revalidate: false, tags: [itemCacheTag("places", key)] }
  )();

async function orNullWhenMissing(promise) {
  try {
    return await promise;
  } catch (err) {
    if (err?.message === ITEM_NOT_FOUND) return null;
    throw err;
  }
}

/**
 * Resolves a tour URL segment (normally the slug, or the Firestore ID of an
 * old link) to an active tour, or null. Refreshed when that tour is saved.
 */
export async function getCachedTourBySlugOrId(param) {
  const key = decodeParam(param);
  const knownId = await knownItemId(key, getCachedToursForRelated);
  return orNullWhenMissing(cachedTourItem(key, knownId).then(correctTour));
}

/** Same as getCachedTourBySlugOrId, for places. */
export async function getCachedPlaceBySlugOrId(param) {
  const key = decodeParam(param);
  const knownId = await knownItemId(key, getCachedPlacesForRelated);
  return orNullWhenMissing(cachedPlaceItem(key, knownId).then(correctPlace));
}

/**
 * Cached getter for the community posts feed. Visitors write these from the
 * site, not the admin panel, so nothing revalidates the 'posts' tag: this is
 * the one cache that still refreshes daily (it affects only the 5 /posts pages).
 */
export const getCachedPosts = (limitCount = 6) =>
  unstable_cache(
    async () => {
      try {
        const posts = await listPostSummaries(limitCount);
        return serializeForClient(Array.isArray(posts) ? posts : []);
      } catch (err) {
        console.error("[getCachedPosts] Error:", err);
        return [];
      }
    },
    [`all-posts-cache-${limitCount}`],
    {
      revalidate: 86400,
      tags: ["posts"],
    }
  )();

/**
 * Cached getter for Hotels.
 * Cached until an admin save refreshes the tag with 'hotels'.
 */
export const getCachedHotels = orEmptyOnError("getCachedHotels", unstable_cache(
  async () => {
    return serializeForClient(await fetchHotels());
  },
  ["all-hotels-cache"],
  {
    revalidate: false,
    tags: ["hotels"],
  }
));

/**
 * Cached getter for site-wide reviews (admin-entered or synced from Google).
 * Cached until an admin save refreshes the tag with 'reviews'. Returns [] when none exist, so
 * pages can simply omit review UI instead of showing placeholders.
 */
export const getCachedReviews = orEmptyOnError("getCachedReviews", unstable_cache(
  async () => {
    return serializeForClient(await fetchReviews());
  },
  ["site-reviews-cache"],
  {
    revalidate: false,
    tags: ["reviews"],
  }
));

/**
 * The seasonal transfer price table, normalized (defaults when nothing is
 * saved). Cached until the admin pricing tab, or the season cron
 * (/api/cron/transfer-season), refreshes the "transfers" tag.
 */
export const getCachedTransferPrices = unstable_cache(
  async () => {
    // A failed read throws, so it is not cached: loadTransferPrices() below
    // shows the last known (or default) prices and the next call tries again.
    return normalizeTransferPrices(serializeForClient(await readTransferPrices()));
  },
  ["transfer-prices-cache-v2"],
  { revalidate: false, tags: ["transfers"] }
);

/**
 * Loads the saved table into the shared price module, so every quote on
 * this server (pages, booking check, assistants) uses it. Returns the table,
 * e.g. for the calculator's props.
 */
export async function loadTransferPrices() {
  try {
    return setTransferPrices(await getCachedTransferPrices());
  } catch (err) {
    console.error("[loadTransferPrices]", err?.message || err);
    return getTransferPrices();
  }
}

/**
 * Places added by hand in the admin panel, searched before OpenStreetMap.
 * Same tag as the prices, so saving either refreshes both.
 */
export const getCachedCustomTransferPlaces = unstable_cache(
  async () => {
    try {
      return await getCustomTransferPlaces();
    } catch (err) {
      console.error("[getCachedCustomTransferPlaces] Error:", err);
      return [];
    }
  },
  ["transfer-custom-places-cache"],
  { revalidate: false, tags: ["transfers"] }
);

/**
 * Slug/ID pairs for every tour and place; proxy.js uses them (via
 * /content-index.json) to redirect ID URLs and 404 unknown ones.
 */
export async function getContentIndex() {
  const [tours, places] = await Promise.all([getCachedTours(), getCachedPlaces()]);
  const pairs = (list) =>
    (Array.isArray(list) ? list : [])
      .filter((item) => item?.id)
      .map((item) => ({ id: String(item.id), slug: getContentSlug(item) }));
  return { tours: pairs(tours), places: pairs(places) };
}
