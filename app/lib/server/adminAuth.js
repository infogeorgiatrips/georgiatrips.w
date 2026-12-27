import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getConfig, setConfig } from "./inboxStore";
import { logSecurityEvent } from "../security";

const DEFAULT_PROJECT_ID = "georgiatripsge";
// Guard: env vars may contain broken placeholders like "KEY=VALUE" from a bad
// Vercel import.  A valid Firebase Web API key always starts with "AIza".
const _rawApiKey =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
  process.env.FIREBASE_API_KEY ||
  "";
const FIREBASE_WEB_API_KEY =
  _rawApiKey && _rawApiKey.startsWith("AIza")
    ? _rawApiKey
    : "AIzaSyAuLpaONrIUwnJJ3ycgzWWlSTiujotfo4U";

// Short in-memory token cache to prevent redundant REST API roundtrips
const tokenCache = new Map();
const CACHE_TTL_MS = 60 * 1000;

function getCached(token) {
  const item = tokenCache.get(token);
  if (item && Date.now() - item.timestamp < CACHE_TTL_MS) {
    return item.data;
  }
  return null;
}

function setCached(token, data) {
  if (tokenCache.size > 200) {
    const oldestKey = tokenCache.keys().next().value;
    tokenCache.delete(oldestKey);
  }
  tokenCache.set(token, { timestamp: Date.now(), data });
}

export function getAdminApp() {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || DEFAULT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!clientEmail || !privateKey) return null;

  try {
    return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  } catch (err) {
    console.error("[adminAuth] Failed to initialize Firebase Admin SDK:", err.message);
    return null;
  }
}

// Firestore with server privileges (bypasses security rules), for routes that
// write data no browser may write, like incoming WhatsApp messages. Null when
// FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY are not set.
export function getAdminDb() {
  const app = getAdminApp();
  return app ? getFirestore(app) : null;
}

/**
 * Verifies a Firebase ID token via Google Identity Toolkit REST API
 * when Service Account credentials are not provided in environment variables.
 */
async function verifyTokenViaRest(token, projectId) {
  const cached = getCached(token);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[adminAuth] Token lookup failed: HTTP ${res.status}`, body.slice(0, 300));
      return { error: "Invalid or expired authentication token", status: 401 };
    }

    const data = await res.json();
    const userData = data?.users?.[0];
    if (!userData) {
      return { error: "User not found", status: 401 };
    }

    let customClaims = {};
    if (userData.customAttributes) {
      try {
        customClaims = JSON.parse(userData.customAttributes);
      } catch (_) {}
    }

    const user = {
      uid: userData.localId,
      email: userData.email || "",
      displayName: userData.displayName || "",
      emailVerified: userData.emailVerified || false,
      facebook: (userData.providerUserInfo || []).some((p) => p?.providerId === "facebook.com"),
      admin: customClaims.admin === true,
      ...customClaims,
    };

    const result = { user };
    setCached(token, result);
    return result;
  } catch (err) {
    console.error("[adminAuth] Token REST verification error:", err.message);
    return { error: "Authentication verification failed", status: 500 };
  }
}

/**
 * Checks if a user has admin privileges by inspecting Firestore /users/{uid} document.
 */
async function checkIsAdminViaRest(user, token, projectId) {
  if (user.admin === true || user.isAdmin === true) return true;

  try {
    const fsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${user.uid}`;
    const res = await fetch(fsUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const docData = await res.json();
      const isAdmin = docData?.fields?.isAdmin?.booleanValue === true;
      if (isAdmin) {
        user.admin = true;
        user.isAdmin = true;
        return true;
      }
    }
  } catch (err) {
    console.error("[adminAuth] Firestore REST check error:", err.message);
  }

  return false;
}

const knownAdmins = new Map();
const KNOWN_ADMIN_TTL_MS = 10 * 60 * 1000;

async function grantAdminClaim(app, uid) {
  try {
    const auth = getAuth(app);
    const { customClaims } = await auth.getUser(uid);
    if (customClaims?.admin !== true) await auth.setCustomUserClaims(uid, { ...customClaims, admin: true });
  } catch (err) {
    console.error("[adminAuth] could not set admin claim:", err.message);
  }
}

// Neon copy of the admin list (inbox_config "admins": { uids: [...] }).
async function isListedAdmin(uid) {
  if (!process.env.DATABASE_URL) return false;
  try {
    return ((await getConfig("admins"))?.uids || []).includes(uid);
  } catch (err) {
    console.error("[adminAuth] Neon admin list unavailable:", err.message);
    return false;
  }
}

async function listAdmin(uid) {
  if (!process.env.DATABASE_URL) return;
  try {
    const uids = (await getConfig("admins"))?.uids || [];
    if (!uids.includes(uid)) await setConfig("admins", { uids: [...uids, uid] });
  } catch (err) {
    console.error("[adminAuth] could not list admin in Neon:", err.message);
  }
}

// Every admin API check goes through here; refusals are logged as security
// events (no token contents). Firebase ID tokens are signed by Google, so a
// refused token cannot be "guessed" into a valid one: password guessing is
// limited by Firebase Auth itself on the sign-in side.
export async function requireAdmin(request) {
  const result = await checkAdmin(request);
  if (result?.error) {
    logSecurityEvent("admin_auth_refused", request, { status: result.status, reason: result.error });
  }
  return result;
}

async function checkAdmin(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return { error: "Authentication required", status: 401 };

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || DEFAULT_PROJECT_ID;
  const app = getAdminApp();

  if (app) {
    try {
      // No revocation check: it costs a Firebase Auth round trip on every
      // call, and the admin inbox polls every few seconds. Tokens still
      // expire within the hour.
      const decoded = await getAuth(app).verifyIdToken(token);

      // Check custom claims first, then Firestore users collection. The admin
      // panel polls its inbox every few seconds, so a Firestore hit is
      // remembered here and turned into an `admin` claim: the next ID token
      // (refreshed hourly) proves admin without any Firestore read.
      let isAdmin = decoded.admin === true || (knownAdmins.get(decoded.uid) || 0) > Date.now();
      // Admins are also listed in Neon, which has no read quota: when
      // Firestore's free reads run out, the admin panel still opens.
      if (!isAdmin && (await isListedAdmin(decoded.uid))) {
        isAdmin = true;
        knownAdmins.set(decoded.uid, Date.now() + KNOWN_ADMIN_TTL_MS);
        grantAdminClaim(app, decoded.uid);
      }
      if (!isAdmin) {
        const userDoc = await getFirestore(app).collection("users").doc(decoded.uid).get();
        isAdmin = userDoc.exists && userDoc.data()?.isAdmin === true;
        if (isAdmin) {
          knownAdmins.set(decoded.uid, Date.now() + KNOWN_ADMIN_TTL_MS);
          grantAdminClaim(app, decoded.uid);
          listAdmin(decoded.uid);
        }
      }

      if (!isAdmin) return { error: "Admin access required", status: 403 };
      return { user: decoded };
    } catch (err) {
      console.error("[adminAuth] Admin SDK verification error:", err.message);
      // Fall through to REST verification in case of SDK token clock skew or cache error
    }
  }

  // Fallback to Google REST API token verification
  const restAuth = await verifyTokenViaRest(token, projectId);
  if (restAuth.error) return restAuth;

  const isAdmin = await checkIsAdminViaRest(restAuth.user, token, projectId);
  if (!isAdmin) return { error: "Admin access required", status: 403 };

  return { user: restAuth.user };
}

export async function requireAuthenticatedUser(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return { error: "Authentication required", status: 401 };

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || DEFAULT_PROJECT_ID;
  const app = getAdminApp();

  if (app) {
    try {
      return { user: await getAuth(app).verifyIdToken(token, true) };
    } catch (err) {
      console.error("[adminAuth] Admin SDK user auth error:", err.message);
      // Fall through to REST verification
    }
  }

  // Fallback to Google REST API token verification
  return await verifyTokenViaRest(token, projectId);
}

// Same rule as isVerifiedUser() in firestore.rules: a confirmed e-mail address
// or a Facebook account. Anyone can register a made-up address through
// Firebase's public API and get a valid token without ever confirming it; the
// site's own sign-in turns such accounts away, so the API must too.
export function isVerifiedUser(user) {
  return Boolean(
    user &&
      (user.admin === true ||
        user.email_verified === true ||
        user.emailVerified === true ||
        user.facebook === true ||
        user.firebase?.sign_in_provider === "facebook.com")
  );
}

/** requireAuthenticatedUser, for people with a confirmed account only. */
export async function requireVerifiedUser(request) {
  const result = await requireAuthenticatedUser(request);
  if (result.error) return result;
  if (!isVerifiedUser(result.user)) {
    logSecurityEvent("unverified_user_refused", request);
    return { error: "Please confirm your e-mail address first", status: 403 };
  }
  return result;
}
