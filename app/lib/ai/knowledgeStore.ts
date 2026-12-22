import "server-only";
import { randomUUID } from "node:crypto";
import { revalidateTag, unstable_cache } from "next/cache";
import { getAdminDb } from "../server/adminAuth";
import {
  EntryError,
  MAX_PINNED,
  cleanEntryInput,
  isStatus,
  normalizeEntry,
  type KnowledgeEntry,
  type KnowledgeStatus,
} from "./knowledgeEntry.ts";

// Knowledge base entries in Firestore, collection `knowledge_entries` (new;
// no existing collection is touched). Read and written only on the server
// with the Admin SDK, so firestore.rules can keep the collection closed to
// browsers. The assistant reads the published ones through a cache that each
// admin change refreshes (tag "ai-knowledge"); nothing refreshes it on a
// timer, so it costs one Firestore read per change, not per chat.

const COLLECTION = "knowledge_entries";
export const KNOWLEDGE_TAG = "ai-knowledge";
const DEPLOY_KEY = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local";

function store() {
  const db = getAdminDb();
  if (!db) throw new EntryError("Firebase Admin SDK is not configured (FIREBASE_ADMIN_* in Vercel)", 503);
  return db.collection(COLLECTION);
}

export async function listEntries(): Promise<KnowledgeEntry[]> {
  const snap = await store().get();
  return snap.docs
    .map((d: any) => normalizeEntry(d.id, d.data()))
    .sort((a: KnowledgeEntry, b: KnowledgeEntry) => b.updatedAt - a.updatedAt);
}

async function loadPublished(): Promise<KnowledgeEntry[]> {
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db.collection(COLLECTION).where("status", "==", "published").get();
  return snap.docs.map((d: any) => normalizeEntry(d.id, d.data()));
}

// Errors are thrown, never cached (like cachedData.js): an empty list stored
// after one failed read would stay until the next admin change.
export const getPublishedEntries = unstable_cache(loadPublished, ["ai-knowledge-published", DEPLOY_KEY], {
  revalidate: false,
  tags: [KNOWLEDGE_TAG],
});

function refresh() {
  revalidateTag(KNOWLEDGE_TAG, { expire: 0 });
}

async function checkPinnedLimit(id: string | null) {
  const published = await loadPublished();
  const pinned = published.filter((e) => e.pinned && e.id !== id).length;
  if (pinned >= MAX_PINNED) throw new EntryError(`max_pinned_${MAX_PINNED}`);
}

// Creates (no id) or edits an entry. Editing keeps its status: an edited
// published entry is live at once, with its version raised.
export async function saveEntry(input: Record<string, unknown>, actor: string): Promise<KnowledgeEntry> {
  const fields = cleanEntryInput(input);
  const id = typeof input.id === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(input.id) ? input.id : null;
  const now = Date.now();
  const col = store();
  if (!id) {
    const newId = randomUUID();
    const entry = { ...fields, status: "draft", version: 1, createdAt: now, updatedAt: now, updatedBy: actor, publishedAt: null };
    await col.doc(newId).set(entry);
    return normalizeEntry(newId, entry);
  }
  const ref = col.doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new EntryError("not_found", 404);
  const current = normalizeEntry(id, snap.data() || {});
  if (fields.pinned && !current.pinned && current.status === "published") await checkPinnedLimit(id);
  const patch = { ...fields, version: current.version + 1, updatedAt: now, updatedBy: actor };
  await ref.set(patch, { merge: true });
  if (current.status === "published") refresh();
  return normalizeEntry(id, { ...snap.data(), ...patch });
}

export async function setEntryStatus(id: string, status: KnowledgeStatus, actor: string): Promise<KnowledgeEntry> {
  if (!isStatus(status)) throw new EntryError("bad_status");
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new EntryError("not_found", 404);
  const ref = store().doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new EntryError("not_found", 404);
  const current = normalizeEntry(id, snap.data() || {});
  if (status === "published" && current.pinned && current.status !== "published") await checkPinnedLimit(id);
  const now = Date.now();
  const patch: Record<string, unknown> = { status, updatedAt: now, updatedBy: actor };
  if (status === "published") patch.publishedAt = now;
  await ref.set(patch, { merge: true });
  // Publishing, unpublishing or archiving changes what the assistant reads.
  if (status === "published" || current.status === "published") refresh();
  return normalizeEntry(id, { ...snap.data(), ...patch });
}
