// Visitor events for Google Analytics 4 and the Meta Pixel.
//
// Nothing starts before the visitor presses "Accept" in the cookie banner
// (lib/consent.js): no library is loaded, no cookie set, nothing sent.
// components/AnalyticsTracker.js loads the libraries after that.
//
// Visits used to be copied to Firestore too (visitor_sessions,
// analytics_events). That took several writes per visitor from the same free
// daily quota the bookings are saved with, and the collections had to stay
// open to anyone, so a bot could have used the quota up and stopped bookings.
// Nothing here writes to a database any more (2026-12).
import { readConsent } from "./consent";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID || "";
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_ID || "";
const META_PIXEL_ID = "4302985556633819";

// The libraries to load once tracking may run. Before switching Clarity on
// (it records screens), name it in the banner and in the privacy policy.
export const TRACKER_SCRIPTS = [
  { id: "fb-pixel-lib", src: "https://connect.facebook.net/en_US/fbevents.js" },
  ...(GA_ID ? [{ id: "ga4-lib", src: `https://www.googletagmanager.com/gtag/js?id=${GA_ID}` }] : []),
  ...(CLARITY_ID ? [{ id: "ms-clarity", src: `https://www.clarity.ms/tag/${CLARITY_ID}` }] : []),
];

// ── Owner & team devices ────────────────────────────────────
// Set on a device when an admin opens the admin panel (or by hand from the
// analytics tab), so the team's own browsing of the site never counts as a
// visitor — not in GA4 or the Meta Pixel, whatever the cookie banner says.
export const NO_TRACK_KEY = "gt_no_track";

export function isTrackingDisabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(NO_TRACK_KEY) === "1";
  } catch (_) {
    return false;
  }
}

// "1" = not counted, "0" = the admin chose to be counted on this device.
export function setTrackingDisabled(disabled) {
  try {
    window.localStorage.setItem(NO_TRACK_KEY, disabled ? "1" : "0");
  } catch (_) {}
}

// Called by the admin panel: marks the device once, and leaves it alone if
// the admin switched counting back on.
export function markAdminDevice() {
  try {
    if (window.localStorage.getItem(NO_TRACK_KEY) === null) setTrackingDisabled(true);
  } catch (_) {}
}

/** Accepted by the visitor, and not one of the team's devices. */
export function mayTrack() {
  return readConsent() === "granted" && !isTrackingDisabled();
}

// ── Starting and stopping ───────────────────────────────────
let state = "off"; // "off" | "on" | "paused" (consent withdrawn on this page)
let lastPageView = "";
// Events of the current page from before the visitor answered the banner. They
// wait here, in memory only, and are sent if the answer is "Accept".
let pending = [];

const pageUrl = () => window.location.pathname + window.location.search;

function sendMetaPageView() {
  lastPageView = pageUrl();
  window.fbq("track", "PageView");
}

// Sets up the command queues; the libraries replay them when they load.
function startTrackers() {
  if (state === "on") return;
  const w = window;
  const resumed = state === "paused";
  state = "on";

  if (GA_ID) {
    w[`ga-disable-${GA_ID}`] = false;
    if (!resumed) {
      w.dataLayer = w.dataLayer || [];
      // gtag reads the `arguments` object itself, so no rest parameters here.
      w.gtag = w.gtag || function gtag() { w.dataLayer.push(arguments); };
      // Google asks for the visitor's choice in this form (Consent Mode v2).
      w.gtag("consent", "default", {
        ad_storage: "granted",
        ad_user_data: "granted",
        ad_personalization: "granted",
        analytics_storage: "granted",
      });
      w.gtag("js", new Date());
      w.gtag("config", GA_ID);
    }
  }

  if (!w.fbq) {
    const fbq = function fbq() {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue: [] });
    w.fbq = fbq;
    w._fbq = w._fbq || fbq;
  }
  if (resumed && w.fbq.callMethod) w.fbq("consent", "grant");
  else w.fbq("init", META_PIXEL_ID);
  sendMetaPageView();

  if (CLARITY_ID) {
    w.clarity = w.clarity || function clarity() { (w.clarity.q = w.clarity.q || []).push(arguments); };
    w.clarity("consentv2", { ad_Storage: "granted", analytics_Storage: "granted" });
  }

  const waiting = pending.filter((event) => event.path === w.location.pathname);
  pending = [];
  for (const { name, params } of waiting) send(name, params);
}

/**
 * Meta's page view, once per address (GA4 counts address changes itself). The
 * first one starts the trackers. Does nothing without consent.
 */
export function trackPageView() {
  if (typeof window === "undefined" || !mayTrack()) return;
  if (state !== "on") startTrackers();
  else if (pageUrl() !== lastPageView) sendMetaPageView();
}

/** After "Decline": nothing more is sent, and the trackers' cookies are deleted. */
export function stopTrackers() {
  if (typeof window === "undefined") return;
  const w = window;
  pending = [];
  if (state === "on") {
    state = "paused";
    if (GA_ID) w[`ga-disable-${GA_ID}`] = true;
    if (w.fbq.callMethod) w.fbq("consent", "revoke");
    else w.fbq.queue.length = 0;
    if (CLARITY_ID) w.clarity("consent", false);
  }
  clearTrackingCookies();
  try {
    for (const key of PIXEL_STORAGE) w.localStorage.removeItem(key);
  } catch (_) {}
}

const TRACKING_COOKIE = /^(_ga|_gid|_gat|_gcl|_fbp|_fbc|_clck|_clsk)/;
// What the Meta Pixel keeps in localStorage besides its cookies.
const PIXEL_STORAGE = ["lastExternalReferrer", "lastExternalReferrerTime"];

// A cookie is only deleted when the domain matches the one it was set with,
// which here is the bare domain or the host itself.
function clearTrackingCookies() {
  const names = document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => TRACKING_COOKIE.test(n));
  if (!names.length) return;
  const labels = window.location.hostname.split(".");
  const domains = ["", ...labels.slice(0, -1).map((_, i) => `; domain=.${labels.slice(i).join(".")}`)];
  for (const name of names) {
    for (const domain of domains) document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }
}

// ── Track Custom Actions & Conversions ───────────────────────
// (WhatsApp Clicks, Call Clicks, Tour Bookings, Tour Views)
// async only for its callers, who chain .catch(): a failure here must never
// break a booking.
export async function trackEvent(name, params = {}) {
  if (typeof window === "undefined" || isTrackingDisabled()) return;
  const consent = readConsent();
  if (consent === "granted") {
    startTrackers();
    send(name, params);
  } else if (consent === null) {
    const path = window.location.pathname;
    pending = [...pending.filter((event) => event.path === path), { path, name, params }].slice(-20);
  }
}

function send(name, params) {
  try {
    const meta = toMetaEvent(name, params);
    if (meta) window.fbq(...meta);
  } catch (_) {}
  try {
    if (GA_ID) window.gtag("event", ...toGa4Event(name, params));
  } catch (_) {}
}

// A booking is a request paid on the day, so success is a lead, not a purchase
// — in both systems. (Meta got "Purchase" for tours until 2026-12, which
// counted unpaid and later cancelled requests as revenue.)

/** The arguments of the fbq() call for an event. */
export function toMetaEvent(name, params = {}) {
  const tourIds = params.tourId ? [String(params.tourId)] : [];
  const value = Number(params.price ?? params.value) || 0;
  switch (name) {
    case "click_whatsapp":
    case "click_call":
      return ["track", "Contact", { content_name: name, ...params }];
    case "book_tour_success":
      return ["track", "Lead", {
        content_name: params.tourTitle || "Tour Booking",
        content_category: "Tour",
        content_ids: tourIds,
        content_type: "product",
        value,
        currency: "GEL",
        num_items: Number(params.people) || 1,
      }, params.eventId ? { eventID: String(params.eventId) } : undefined];
    case "book_transfer_success":
      return ["track", "Lead", {
        content_name: `Transfer: ${params.vehicle} (${params.pickup} -> ${params.dropoff})`,
        content_category: "Transfer",
        value,
        currency: "GEL",
      }, params.eventId ? { eventID: String(params.eventId) } : undefined];
    case "begin_checkout":
      return ["track", "InitiateCheckout", {
        content_name: params.tourTitle || params.label || "Book Tour",
        content_ids: tourIds,
        value,
        currency: "GEL",
      }];
    case "view_tour_detail":
      return ["track", "ViewContent", {
        content_name: params.tourTitle,
        content_ids: tourIds,
        content_type: "product",
        value,
        currency: "GEL",
      }];
    default:
      return ["trackCustom", name, params];
  }
}

// Booking-funnel events go to GA4 under its recommended names, with the
// value/currency/items shape GA4 reports and Google Ads conversions expect.
const GA4_FUNNEL_EVENTS = {
  view_tour_detail: "view_item",
  begin_checkout: "begin_checkout",
  book_tour_success: "generate_lead",
  book_transfer_success: "generate_lead",
  book_tour_failed: "booking_failed",
};

/** [name, parameters] of the GA4 event. */
export function toGa4Event(eventName, params = {}) {
  const gaName = GA4_FUNNEL_EVENTS[eventName];
  if (!gaName) return [eventName, params];
  const value = Number(params.price ?? params.value) || 0;
  const item = {
    item_id: String(params.tourId || params.content_ids?.[0] || eventName),
    item_name: params.tourTitle || params.content_name || "",
    item_category: params.tourType || params.type || "",
    price: value,
    quantity: Number(params.people) || 1,
  };
  return [
    gaName,
    {
      ...params,
      currency: "GEL",
      value,
      items: [item],
      ...(params.eventId || params.bookingId ? { transaction_id: String(params.eventId || params.bookingId) } : {}),
      ...(eventName === "book_transfer_success" ? { lead_type: "transfer" } : eventName === "book_tour_success" ? { lead_type: "tour" } : {}),
    },
  ];
}
