// GeorgiaTrips — Marketing Attribution & UTM Tracking Service
//
// Which campaign brought the visitor, for the booking record. Until the visitor
// accepts cookies it is only kept in the page's memory (it lasts while they
// browse, not after a reload) and without the ad networks' click IDs, which
// identify a person. After "Accept" it is stored in the browser.
import { readConsent } from "./consent";

const UTM_STORAGE_KEY = "gt_marketing_attribution";

let current = null;

function store() {
  if (!current || readConsent() !== "granted") return;
  try {
    sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(current));
    localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(current));
  } catch (_) {
    // Storage is disabled: the copy in memory is enough for this visit.
  }
}

/**
 * Capture marketing parameters from the current URL.
 * Called on the first visit, on route changes and when the consent changes.
 */
export function captureMarketingParams() {
  if (typeof window === "undefined") return;

  const urlParams = new URLSearchParams(window.location.search);
  const read = (name) => urlParams.get(name) || "";

  // Only update if at least one marketing parameter is present in the current URL
  if (["utm_source", "utm_medium", "utm_campaign", "utm_content", "fbclid", "gclid"].some(read)) {
    current = {
      utm_source: read("utm_source"),
      utm_medium: read("utm_medium"),
      utm_campaign: read("utm_campaign"),
      utm_content: read("utm_content"),
      utm_term: read("utm_term"),
      fbclid: read("fbclid"),
      gclid: read("gclid"),
      landingPage: window.location.pathname,
      capturedAt: new Date().toISOString(),
    };
  }
  store();
}

/** After "Decline": nothing about the campaign stays in the browser. */
export function clearStoredAttribution() {
  try {
    sessionStorage.removeItem(UTM_STORAGE_KEY);
    localStorage.removeItem(UTM_STORAGE_KEY);
  } catch (_) {}
}

/**
 * Retrieve the marketing attribution for booking creation.
 */
export function getStoredMarketingAttribution() {
  if (typeof window === "undefined") {
    return { source: "website" };
  }

  const granted = readConsent() === "granted";
  let found = current;
  if (granted) {
    try {
      const raw = sessionStorage.getItem(UTM_STORAGE_KEY) || localStorage.getItem(UTM_STORAGE_KEY);
      if (raw) found = JSON.parse(raw);
    } catch (_) {}
  }

  return {
    source: "website",
    utm_source: found?.utm_source || "",
    utm_medium: found?.utm_medium || "",
    utm_campaign: found?.utm_campaign || "",
    utm_content: found?.utm_content || "",
    fbclid: (granted && found?.fbclid) || "",
    landingPage: found?.landingPage || window.location.pathname,
  };
}
