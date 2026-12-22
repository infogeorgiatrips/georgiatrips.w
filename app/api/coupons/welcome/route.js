import { NextResponse } from "next/server";
import { getClientIp, isCrossSiteRequest, logSecurityEvent } from "../../../lib/security";
import { countAndCheck } from "../../../lib/server/distributedRateLimit";
import { isIpClaimed, onePerIp, recordClaimedIp } from "../../../lib/server/couponUsage";

// The welcome-coupon popup's "one per IP" check (admin → კუპონები).
//   GET   { claimed }  whether this visitor's IP already took the coupon
//   POST               remembers that it did
// The IP is the one the server sees, never one sent by the browser. Browsers
// used to read and write these records in Firestore themselves, which left
// the collection open to anyone (see firestore.rules).
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };
// Far above real use; stops a many-address bot from spending the write quota.
const CLAIMS_PER_DAY = 300;

// Answers per IP, so reloading the page does not cost a Firestore read.
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 2000;
const answers = new Map(); // ip -> { at, claimed }

function remember(ip, claimed) {
  if (answers.size >= CACHE_MAX) answers.delete(answers.keys().next().value);
  answers.set(ip, { at: Date.now(), claimed });
}

async function alreadyClaimed(ip) {
  const hit = answers.get(ip);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.claimed;
  const claimed = await isIpClaimed(ip);
  remember(ip, claimed);
  return claimed;
}

export async function GET(request) {
  const ip = getClientIp(request);
  try {
    const claimed = ip !== "unknown" && (await onePerIp()) && (await alreadyClaimed(ip));
    return NextResponse.json({ claimed }, { headers: HEADERS });
  } catch (err) {
    // The booking server checks the coupon itself, so showing it is harmless.
    console.warn("[coupons/welcome]", err?.message || err);
    return NextResponse.json({ claimed: false }, { headers: HEADERS });
  }
}

export async function POST(request) {
  if (isCrossSiteRequest(request)) {
    logSecurityEvent("coupon_cross_site", request);
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: HEADERS });
  }
  const ip = getClientIp(request);
  try {
    if (ip !== "unknown" && (await onePerIp()) && !(await alreadyClaimed(ip))) {
      const budget = await countAndCheck("coupon:claims", CLAIMS_PER_DAY, 86400);
      if (budget.limited) logSecurityEvent("coupon_claims_limited", request);
      else {
        await recordClaimedIp(ip);
        remember(ip, true);
      }
    }
  } catch (err) {
    console.warn("[coupons/welcome]", err?.message || err);
  }
  return NextResponse.json({ ok: true }, { headers: HEADERS });
}
