// The visitor's answer to the cookie banner (components/CookieConsent.js).
//
// Nothing that is not needed to run the site may start before "Accept": Google
// Analytics, the Meta Pixel and Clarity all wait for readConsent() to be
// "granted" (lib/analytics.js). The answer lives in this browser only.

export const CONSENT_KEY = "gt_cookie_consent";
// Fired after every answer; the welcome coupon waits for it (its name is older
// than this file). `storage` tells the other open tabs.
export const CONSENT_EVENT = "gt_cookie_dismissed";
// Asks the banner to open again ("Cookie settings" in the footer).
export const SETTINGS_EVENT = "gt_cookie_settings";

// The answer of this page view when the browser refuses localStorage.
let inMemory = null;

/**
 * "granted", "declined", or null when the visitor has not answered.
 * "accepted" (stored until 2026-12) counts as not answered: that banner spoke
 * of analytics only, not of advertising, so those visitors are asked once more.
 */
export function readConsent() {
  if (typeof window === "undefined") return null;
  let value = inMemory;
  try {
    value = window.localStorage.getItem(CONSENT_KEY) ?? inMemory;
  } catch (_) {}
  return value === "granted" || value === "declined" ? value : null;
}

export function saveConsent(value) {
  inMemory = value;
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch (_) {}
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT));
}

export function openCookieSettings() {
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT));
}

/** Calls back when the answer changes, here or in another tab; returns the unsubscriber. */
export function onConsentChange(callback) {
  const fromOtherTab = (event) => {
    if (event.key === CONSENT_KEY || event.key === null) callback();
  };
  window.addEventListener(CONSENT_EVENT, callback);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(CONSENT_EVENT, callback);
    window.removeEventListener("storage", fromOtherTab);
  };
}
