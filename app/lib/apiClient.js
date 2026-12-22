"use client";

import { auth } from "./firebase";

export async function adminFetch(url, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Authentication required");

  // Force-refresh the ID token so the server never sees an expired token.
  // Firebase caches the refreshed token locally, so this is cheap after the
  // first call in each browser session.
  const token = await user.getIdToken(/* forceRefresh */ true);
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...options, headers });
}
