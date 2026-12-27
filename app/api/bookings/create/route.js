import { NextResponse, after } from "next/server";
import { generateBookingId, generateAccessToken, isValidPhone, BOOKING_STATUSES } from "../../../lib/bookingModel";
import { validateCouponServer, recordCouponUsage } from "../../../lib/server/couponUsage";
import { SERVER_TIME, createDoc, readDoc } from "../../../lib/server/serverStore";
import { getCachedTours } from "../../../lib/server/cachedData";
import { saveBackup } from "../../../lib/server/bookingBackup";
import { VEHICLES, getPrivateVehiclePrices } from "../../../lib/vehicles";
import { notifyNewBooking, sendTelegram } from "../../../lib/server/notifyBooking";
import { requireVerifiedUser } from "../../../lib/server/adminAuth";
import { isTooLateToBook, tooLateMessage } from "../../../lib/bookingLeadTime";
import { checkTransferPrice } from "../../../lib/server/transferPriceCheck";
import { verifyTurnstile } from "../../../lib/server/turnstile";
import { readJsonBody, parseBookingRequest, RequestError } from "../../../lib/server/requestGuards";
import { getClientIp, isCrossSiteRequest, logSecurityEvent } from "../../../lib/security";
import { countAndCheck, recallShared, rememberShared } from "../../../lib/server/distributedRateLimit";
import crypto from "node:crypto";

// Free-text fields are capped: an oversized value would bloat the booking
// document, and a message over Telegram's 4096-character limit is rejected,
// so the team would never hear about that booking.
const clip = (value, max) => String(value ?? "").trim().slice(0, max);
const BOOKING_TYPES = ["tour", "transfer", "custom"];
const MAX_PEOPLE = 60;

// Short-term in-memory cache for anti-spam / duplicate prevention (60 seconds)
const recentSubmissions = new Map();

function cleanOldSubmissions() {
  const now = Date.now();
  for (const [key, timestamp] of recentSubmissions.entries()) {
    if (now - timestamp > 60000) {
      recentSubmissions.delete(key);
    }
  }
}

const MAX_BODY_BYTES = 32 * 1024;

// How long the customer waits for Firestore. It answers in a moment, or (its
// daily quota used up) not for a long time: then the tour's price comes from
// the site's own cache and the booking goes to the backup.
const TOUR_WAIT_MS = 2000;
const SAVE_WAIT_MS = 3500;

async function readTour(id) {
  const reading = readDoc("tours", id);
  let timer;
  const slow = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("slow")), TOUR_WAIT_MS);
  });
  try {
    return await Promise.race([reading, slow]);
  } catch {
    const cached = (await getCachedTours().catch(() => [])).find((t) => t.id === id);
    return cached || (await reading);
  } finally {
    clearTimeout(timer);
  }
}

// Never over another customer's booking: an ID that is taken gets a new one.
async function saveBooking(doc) {
  for (let attempt = 0; ; attempt++) {
    if (await createDoc("bookings", doc.bookingId, doc, { limitMs: SAVE_WAIT_MS })) return;
    // Written by an earlier try of this same call whose answer was lost.
    if ((await readDoc("bookings", doc.bookingId))?.accessToken === doc.accessToken) return;
    if (attempt >= 3) throw new Error("no free booking ID");
    doc.bookingId = generateBookingId();
    doc.meta.eventId = doc.bookingId;
  }
}

// The per-IP limits (proxy.js) do not stop a bot with many addresses. So the
// whole site takes only this many bookings that did not pass Turnstile (it
// failed, or is off). In monitor mode such a booking normally goes through;
// during a flood it is refused, and the form offers WhatsApp. A visitor who
// passes Turnstile is never counted and never refused here.
const UNVERIFIED_LIMITS = [
  { name: "hour", max: 15, seconds: 3600 },
  { name: "day", max: 60, seconds: 86400 },
];

async function unverifiedBudgetSpent(request) {
  for (const { name, max, seconds } of UNVERIFIED_LIMITS) {
    const { limited, count } = await countAndCheck(`bookings:unverified:${name}`, max, seconds);
    if (!limited) continue;
    logSecurityEvent("booking_flood", request, { window: name });
    // Told once per window, not once per refused request.
    if (count === max + 1) {
      after(() =>
        sendTelegram(
          `🛡️ საიტზე ბევრი საეჭვო ჯავშანია (${max}-ზე მეტი ${name === "hour" ? "ერთ საათში" : "დღეში"}). ` +
            "შეუმოწმებელი მოთხოვნები დროებით იბლოკება, ჩვეულებრივი კლიენტები ისევ ჯავშნიან. ბოლო ჯავშნები გადაამოწმეთ ადმინში.",
          "booking-flood"
        )
      );
    }
    return true;
  }
  return false;
}

// Answers a refused request. Turnstile failures say "captcha" so the form can
// offer WhatsApp instead; nothing about why is given away.
function refuse(status, code, error) {
  return NextResponse.json({ success: false, code, error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  try {
    cleanOldSubmissions();

    if (isCrossSiteRequest(request)) {
      logSecurityEvent("booking_cross_site", request, { origin: request.headers.get("origin")?.slice(0, 120) });
      return refuse(403, "forbidden", "Forbidden");
    }

    let body;
    try {
      body = parseBookingRequest(await readJsonBody(request, MAX_BODY_BYTES));
    } catch (err) {
      if (!(err instanceof RequestError)) throw err;
      logSecurityEvent("booking_invalid_request", request, { code: err.code, field: err.field });
      return refuse(err.status, err.code, "Invalid booking request");
    }

    // Honeypot: a field people never see. A bot that fills every input gets
    // an ordinary-looking answer and nothing is saved or sent to the team.
    if (body.website) {
      logSecurityEvent("booking_honeypot", request);
      return NextResponse.json({ success: true, bookingId: generateBookingId(), accessToken: generateAccessToken() });
    }

    // The same request sent twice is recognised by phone, tour, day and people
    // (step 2). Looked up while Turnstile checks, used only after it.
    // Keyed by a hash, so no phone number is stored in Redis.
    const people0 = Math.min(MAX_PEOPLE, Math.max(1, parseInt(body.people ?? body.passengers ?? 1, 10) || 1));
    const idempotencyKey = `${clip(body.phone || body.contactPhone, 32)}_${clip(body.tourId, 200)}_${clip(body.date, 40)}_${people0}`.toLowerCase();
    const sharedKey = `booking:${crypto.createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 40)}`;
    const [captcha, shared] = await Promise.all([
      verifyTurnstile({ token: body.turnstileToken, action: "booking", ip: getClientIp(request) }),
      recallShared(sharedKey),
    ]);
    if (captcha.reason) logSecurityEvent("booking_turnstile_failed", request, { mode: captcha.mode, reason: captcha.reason });
    if (!captcha.ok) {
      return refuse(403, "captcha_failed", "Security check failed. Please try again or contact us on WhatsApp.");
    }
    const type = BOOKING_TYPES.includes(body.type) ? body.type : "tour";
    const tourId = clip(body.tourId, 200);
    const tourTitle = clip(body.tourTitle, 300);
    // A transfer is always one party's own car.
    const tourType = type === "transfer" || body.tourType === "private" ? "private" : "group";
    const date = clip(body.date, 40);
    const {
      name = "",
      phone = "",
      email = "",
      // The transfer form sends its head count as "passengers".
      people = body.passengers ?? 1,
      adults = body.passengers ?? 1,
      children = 0,
      couponCode = null,
      vehicle = "",
    } = body;
    const channel = clip(body.channel || "WhatsApp", 30);
    const notes = clip(body.notes, 1500);
    const language = clip(body.language || "ka", 5);
    const source = body.source && typeof body.source === "object" ? body.source : {};

    // 1. Validate mandatory fields (fallback to Guest if name is empty)
    const rawName = clip(name, 120);
    const cleanName = rawName || (type === "transfer" ? "მგზავრი / Guest" : "მგზავრი / Guest");

    const cleanPhone = clip(phone || body.contactPhone, 32);
    if (!isValidPhone(cleanPhone)) {
      return NextResponse.json(
        { success: false, error: "გთხოვთ მიუთითოთ ვალიდური ტელეფონის ნომერი (მაგ: +995 5XX XX XX XX)" },
        { status: 400 }
      );
    }
    const finalPhone = cleanPhone;

    const totalPeople = Math.min(MAX_PEOPLE, Math.max(1, parseInt(people, 10) || 1));

    // 2. Anti-duplicate / Idempotency check (within 60 seconds)
    if (recentSubmissions.has(idempotencyKey)) {
      const existing = recentSubmissions.get(idempotencyKey);
      if (Date.now() - existing.time < 60000) {
        return NextResponse.json({
          success: true,
          bookingId: existing.bookingId,
          accessToken: existing.accessToken,
          isDuplicate: true,
          message: "თქვენი ჯავშანი უკვე მიღებულია",
        });
      }
    }
    // The same check across server instances (Upstash; skipped without it).
    if (shared && typeof shared === "object" && shared.bookingId) {
      logSecurityEvent("booking_duplicate", request, { scope: "distributed" });
      return NextResponse.json({
        success: true,
        bookingId: shared.bookingId,
        accessToken: shared.accessToken,
        isDuplicate: true,
        message: "თქვენი ჯავშანი უკვე მიღებულია",
      });
    }

    if ((captcha.reason || captcha.mode === "off") && (await unverifiedBudgetSpent(request))) {
      return refuse(403, "captcha_failed", "Security check failed. Please try again or contact us on WhatsApp.");
    }

    // 3. Trusted Server-side Price Calculation
    let unitPrice = 0;
    let baseTotalPrice = 0;
    let calculatedTourTitle = tourTitle || "Georgia Tour";
    let bookedVehicle = VEHICLES[vehicle] ? vehicle : "";
    // True whenever the total below comes from the request body instead of
    // Firestore, so the team knows to check it before confirming.
    let clientPriced = false;
    // The tour's start time from the admin panel, for the 8-hour booking rule.
    let tourStartTime = "";

    if (type === "tour" && tourId) {
      try {
        const tData = await readTour(tourId);
        if (tData) {
          if (tData.active === false) {
            return NextResponse.json(
              { success: false, error: "ეს ტური დროებით არ იჯავშნება / This tour is currently unavailable" },
              { status: 400 }
            );
          }
          if (typeof tData.startTime === "string") tourStartTime = tData.startTime;
          const tPriceGroup = Number(tData.priceGroupNum) || (parseInt(String(tData.priceGroup || "0").replace(/\D/g, ""), 10) || 0);
          const tPricePrivate = Number(tData.pricePrivateNum) || (parseInt(String(tData.pricePrivate || "0").replace(/\D/g, ""), 10) || 0);

          if (tourType === "group") {
            if (!(tPriceGroup > 0)) clientPriced = true;
            unitPrice = tPriceGroup > 0 ? tPriceGroup : (Number(body.unitPrice) || 0);
            baseTotalPrice = unitPrice * totalPeople;
          } else {
            // Per-vehicle private price from the tour document, never the
            // client's number. A vehicle the tour isn't offered in (or no
            // vehicle) falls back to the tour's single private price.
            const vehiclePrices = getPrivateVehiclePrices(tData);
            if (bookedVehicle && vehiclePrices[bookedVehicle]) {
              unitPrice = vehiclePrices[bookedVehicle];
            } else {
              if (Object.keys(vehiclePrices).length) bookedVehicle = "";
              if (!(tPricePrivate > 0)) clientPriced = true;
              unitPrice = tPricePrivate > 0 ? tPricePrivate : (Number(body.unitPrice) || 0);
            }
            baseTotalPrice = unitPrice;
          }

          if (tData.title) {
            calculatedTourTitle = typeof tData.title === "string" ? tData.title : (tData.title[language] || tData.title.ka || tourTitle);
          }
        } else {
          // Tour not in Firestore: keep the request, flagged for a price check.
          clientPriced = true;
          baseTotalPrice = Number(body.price) || Number(body.baseTotalPrice) || 0;
          unitPrice = totalPeople > 0 ? Math.round(baseTotalPrice / totalPeople) : baseTotalPrice;
        }
      } catch (err) {
        clientPriced = true;
        baseTotalPrice = Number(body.price) || 0;
        unitPrice = totalPeople > 0 ? Math.round(baseTotalPrice / totalPeople) : baseTotalPrice;
      }
    } else {
      clientPriced = true;
      // The transfer form sends its quote as "priceGEL".
      baseTotalPrice = Math.max(0, Number(body.price) || Number(body.priceGEL) || 0);
      unitPrice = baseTotalPrice;
    }

    // The route of a transfer. Until now only the phone number reached the
    // booking: the route travelled in the WhatsApp message alone, so a customer
    // who never pressed "send" there left a request nobody could act on.
    const transfer =
      type === "transfer"
        ? {
            pickup: clip(body.pickup, 400),
            dropoff: clip(body.dropoff, 400),
            time: clip(body.time, 10),
            vehicleName: clip(body.vehicleName, 60),
            distanceKm: Number(body.distanceKm) || null,
            durationMinutes: Number(body.duration) || null,
          }
        : null;
    // The transfer form's price comes from the browser: price it again here
    // and flag a difference for the team (the total stays what the customer saw).
    let priceCheck = null;
    if (transfer) {
      priceCheck = await checkTransferPrice({
        vehicle: bookedVehicle,
        distanceKm: transfer.distanceKm,
        clientPrice: baseTotalPrice,
        pickup: transfer.pickup,
        dropoff: transfer.dropoff,
        date,
      }).catch((err) => {
        console.error("[bookings/create] transfer price check failed:", err?.message || err);
        return { status: "unverified", reasons: ["check_failed"] };
      });
      if (priceCheck.status === "match") clientPriced = false;
    }

    if (transfer && (transfer.pickup || transfer.dropoff)) {
      // Place names only: the map links stay in the pickup/dropoff fields.
      const placeName = (text) => text.split(" — http")[0].slice(0, 80) || "?";
      calculatedTourTitle = `Transfer: ${placeName(transfer.pickup)} → ${placeName(transfer.dropoff)}`;
    }

    // Group and private tours are booked at least 8 hours before the start.
    if (type === "tour" && isTooLateToBook(date, tourStartTime)) {
      return NextResponse.json(
        { success: false, code: "too_late", error: tooLateMessage(language) },
        { status: 400 }
      );
    }

    // 4. Secure Server-Side Coupon Validation (Strict Firestore & Whitelist Rules)
    const clientIp = getClientIp(request) === "unknown" ? "127.0.0.1" : getClientIp(request);
    let discountPercent = 0;
    let discountAmount = 0;
    let cleanCouponCode = null;

    // Coupons are for signed-in users only, with a confirmed e-mail (or a
    // Facebook account), so made-up addresses do not get a discount each:
    // otherwise the code is ignored and the booking keeps the full price.
    const couponUser =
      couponCode && typeof couponCode === "string" && couponCode.trim()
        ? (await requireVerifiedUser(request)).user || null
        : null;

    if (couponUser) {
      const couponValidation = await validateCouponServer({
        code: couponCode,
        baseTotalPrice,
        userId: couponUser.uid || couponUser.user_id || "",
      });

      if (couponValidation.valid) {
        cleanCouponCode = couponValidation.code;
        discountPercent = couponValidation.discountPercent;
        discountAmount = couponValidation.discountAmount;
      }
    }

    const finalTotalPrice = Math.max(0, baseTotalPrice - discountAmount);

    // 5. Generate unique Booking ID & Secure Access Token
    // The ID is the document ID; saveBooking never overwrites one.
    let bookingId = generateBookingId();
    const accessToken = generateAccessToken();

    // 6. Build structured booking document
    const bookingDoc = {
      bookingId,
      accessToken,
      status: BOOKING_STATUSES.PENDING,
      type,
      tourId,
      tourTitle: calculatedTourTitle,
      tourSlug: tourId,
      tourType,

      customer: {
        fullName: cleanName,
        phone: finalPhone,
        email: clip(email, 160),
        whatsapp: finalPhone,
        messengerPref: channel,
        country: clip(body.country || "Georgia", 60),
        language,
      },

      trip: {
        date: date || "by_agreement",
        adults: Math.min(MAX_PEOPLE, Math.max(1, parseInt(adults, 10) || totalPeople)),
        children: Math.min(MAX_PEOPLE, Math.max(0, parseInt(children, 10) || 0)),
        totalPeople,
        vehicle: bookedVehicle,
        ...(transfer || {}),
      },

      pricing: {
        unitPrice,
        baseTotalPrice,
        couponCode: cleanCouponCode,
        discountPercent,
        discountAmount,
        totalPrice: finalTotalPrice,
        currency: "GEL",
        clientPriced,
        ...(priceCheck ? { priceCheck } : {}),
      },

      source: {
        source: clip(source.source || "website", 60),
        utm_source: clip(source.utm_source, 200),
        utm_medium: clip(source.utm_medium, 200),
        utm_campaign: clip(source.utm_campaign, 200),
        utm_content: clip(source.utm_content, 200),
        fbclid: clip(source.fbclid, 200),
        landingPage: clip(source.landingPage, 500),
      },

      meta: {
        eventId: bookingId,
      },

      notes: {
        customerNotes: notes,
        adminNotes: "",
      },

      admin: {
        confirmedAt: null,
        confirmedBy: null,
        cancelledAt: null,
        cancelledBy: null,
        cancellationReason: null,
        completedAt: null,
      },

      createdAt: SERVER_TIME,
      createdAtMillis: Date.now(),
      updatedAt: SERVER_TIME,
    };

    // 7. Save to Firestore (doc ID = bookingId). When it cannot take the
    // booking (daily quota used up, outage) or takes too long, keep it in Neon
    // until it can; if the slow write arrives after all, the backup is dropped.
    const couponUse =
      cleanCouponCode && discountAmount > 0
        ? { code: cleanCouponCode, ip: clientIp, userId: couponUser?.uid || "" }
        : null;
    let inBackup = false;
    try {
      await saveBooking(bookingDoc);
      bookingId = bookingDoc.bookingId;
    } catch (err) {
      console.error("[bookings/create] Firestore did not save the booking:", err?.message || err);
      inBackup = await saveBackup(bookingDoc, couponUse);
      if (!inBackup) {
        // Saved nowhere: the team still hears about it, and the customer is
        // told to write on WhatsApp.
        await notifyNewBooking(bookingDoc, "⚠️ ჯავშანი ვერ შეინახა! ადმინში არ გამოჩნდება, დაუკავშირდით კლიენტს.");
        throw err;
      }
    }

    // Alert the team after the response is sent, so the customer never waits on it.
    after(() =>
      notifyNewBooking(
        bookingDoc,
        inBackup ? "ℹ️ ბაზა დროებით გადატვირთულია: ადმინში ეს ჯავშანი მოგვიანებით გამოჩნდება." : ""
      )
    );

    after(async () => (await import("../../../lib/server/pushDevices")).pushNewBooking(bookingDoc));
    // The manager gets it too, while the owner has them switched on.
    after(() =>
      import("../../../lib/server/tourRequests")
        .then((m) => m.sendBookingToManager(bookingDoc))
        .catch((err) => console.error("[bookings/create] manager:", err?.message || err))
    );

    // 8. Record coupon usage & increment count if discount was applied
    // (a booking in the backup records it when it is moved to Firestore).
    if (couponUse && !inBackup) {
      after(() => recordCouponUsage({ ...couponUse, bookingId }).catch((err) => console.error("[api/bookings/create] Coupon usage record error:", err)));
    }

    // Record in local cache for duplicate prevention
    recentSubmissions.set(idempotencyKey, {
      time: Date.now(),
      bookingId,
      accessToken,
    });
    after(() => rememberShared(sharedKey, { bookingId, accessToken }, 60));

    return NextResponse.json({
      success: true,
      bookingId,
      accessToken,
      docId: bookingId,
      booking: {
        bookingId,
        type,
        tourTitle: calculatedTourTitle,
        tourType,
        vehicle: bookedVehicle,
        date: bookingDoc.trip.date,
        totalPeople,
        totalPrice: finalTotalPrice,
        currency: "GEL",
        status: BOOKING_STATUSES.PENDING,
      },
    });
  } catch (error) {
    console.error("[api/bookings/create] Error:", error);
    return NextResponse.json(
      { success: false, error: "ჯავშნის შექმნა ვერ მოხერხდა. გთხოვთ სცადოთ ხელახლა." },
      { status: 500 }
    );
  }
}
