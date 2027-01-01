import { NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp, requireAuthenticatedUser } from "../../../lib/server/adminAuth";
import { isCrossSiteRequest, logSecurityEvent } from "../../../lib/security";

// "Delete account" in the Android app (/delete-account describes it): removes
// the caller's own sign-in and their profile (name, e-mail). firestore.rules
// lets only admins delete a profile, so the app cannot do it by itself.
// Bookings stay. Only ever the account the token belongs to.
export const dynamic = "force-dynamic";

// A stolen or forgotten session must not be enough: sign in again first.
const FRESH_SIGN_IN_SECONDS = 15 * 60;

const answer = (status, body) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (isCrossSiteRequest(request)) {
    logSecurityEvent("account_delete_cross_site", request);
    return answer(403, { error: "forbidden" });
  }
  const { user, error, status } = await requireAuthenticatedUser(request);
  if (error) return answer(status || 401, { error: "unauthorized" });
  const app = getAdminApp();
  if (!app) return answer(503, { error: "unavailable" });
  if (!(Date.now() / 1000 - Number(user.auth_time) < FRESH_SIGN_IN_SECONDS)) return answer(401, { error: "relogin" });
  try {
    const profile = getFirestore(app).collection("users").doc(user.uid);
    // Staff accounts run the admin panel; they are never removed from the app.
    if (user.admin === true || (await profile.get()).data()?.isAdmin === true) return answer(403, { error: "staff_account" });
    await profile.delete();
    await getAuth(app).deleteUser(user.uid);
    return answer(200, { ok: true });
  } catch (err) {
    console.error("[api/app/delete-account]", err?.message || err);
    return answer(500, { error: "failed" });
  }
}
