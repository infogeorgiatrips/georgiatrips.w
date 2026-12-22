import { NextResponse } from "next/server";
import { getCoupon } from "../../../lib/server/couponUsage";

// Looks up one coupon code someone typed: GET ?code=WELCOME10 → { coupon }.
// The browser used to read the coupon from Firestore itself, with no limit on
// how many codes it tried; here proxy.js limits it per IP. Only what the
// booking form shows is returned. /api/bookings/create checks the coupon again.
export const dynamic = "force-dynamic";

const CODE = /^[A-Z0-9_-]{2,40}$/;
const CACHE_MS = 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map(); // code -> { at, coupon }

function publicPart(coupon) {
  if (!coupon) return null;
  const expires = coupon.expiresAt ? new Date(coupon.expiresAt).getTime() : NaN;
  return {
    code: coupon.code || coupon.id,
    title: coupon.title || "",
    discountPercent: Number(coupon.discountPercent) || 10,
    maxDiscountGEL: Number(coupon.maxDiscountGEL) || 0,
    usageType: coupon.usageType || "multiple",
    // The booking refuses an expired code, so the form must not accept it.
    active: Boolean(coupon.active) && !(expires < Date.now()),
  };
}

export async function GET(request) {
  const headers = { "Cache-Control": "private, max-age=60" };
  const code = (new URL(request.url).searchParams.get("code") || "").trim().toUpperCase();
  if (!CODE.test(code)) return NextResponse.json({ coupon: null }, { headers });

  let hit = cache.get(code);
  if (!hit || Date.now() - hit.at > CACHE_MS) {
    hit = { at: Date.now(), coupon: publicPart(await getCoupon(code)) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(code, hit);
  }
  return NextResponse.json({ coupon: hit.coupon }, { headers });
}
