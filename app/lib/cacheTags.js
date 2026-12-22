// Cache tag of one tour's or place's own data (see app/lib/server/cachedData.js).
// Shared with the revalidate API, which refreshes it when that item is saved.
export function itemCacheTag(kind, slug) {
  return `${kind}-item:${slug}`;
}
