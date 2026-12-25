"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { trackEvent, trackPageView, mayTrack, stopTrackers, TRACKER_SCRIPTS } from "../lib/analytics";
import { captureMarketingParams, clearStoredAttribution } from "../lib/utmTracker";
import { useConsent } from "../lib/useConsent";

// The words of a booking button in the site's five languages. A word start is
// required, or every "Facebook" link would count as a booking click.
const BOOK_LABEL = /(^|[^\p{L}])(book|დაჯავშნ|დაჯავშენ|заброниров|rezervasyon|احجز)/iu;

// A link without its query: prefilled WhatsApp messages carry booking numbers,
// dates and group sizes, which are nobody else's business.
const withoutQuery = (href) => href.split("?")[0];

export default function AnalyticsTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const consent = useConsent();
  const inAdmin = Boolean(pathname && pathname.startsWith("/admin"));

  // ── Track Page Changes ───────────────────────────────────
  useEffect(() => {
    // Capture any incoming marketing parameters (UTM & fbclid)
    captureMarketingParams();

    // Don't track admin panel visits to avoid polluting visitor analytics.
    if (!inAdmin) trackPageView();
  }, [pathname, searchParams, consent, inAdmin]);

  useEffect(() => {
    if (consent !== "declined") return;
    stopTrackers();
    clearStoredAttribution();
  }, [consent]);

  // ── Global Smart Click Interceptor ─────────────────────────
  // Automatically captures WhatsApp, Call, Tour clicks without manual wiring
  useEffect(() => {
    const handleGlobalClick = (e) => {
      try {
        const target = e.target.closest("a, button, [data-track-action]");
        if (!target) return;

        const href = target.getAttribute("href") || "";
        const trackAction = target.getAttribute("data-track-action");
        const trackLabel = (target.getAttribute("data-track-label") || target.innerText?.trim() || "").slice(0, 100);

        // 1. Explicit data-track-action
        if (trackAction) {
          trackEvent(trackAction, { label: trackLabel, href: withoutQuery(href) });
          return;
        }

        // 2. WhatsApp click
        if (
          href.includes("wa.me") ||
          href.includes("whatsapp.com") ||
          href.includes("api.whatsapp.com") ||
          target.classList.contains("whatsapp-btn")
        ) {
          trackEvent("click_whatsapp", {
            label: trackLabel || "WhatsApp Chat",
            href: withoutQuery(href),
            page: window.location.pathname,
          });
          return;
        }

        // 3. Phone Call click
        if (href.startsWith("tel:")) {
          trackEvent("click_call", {
            phone: href.replace("tel:", ""),
            label: trackLabel || "Phone Call",
            page: window.location.pathname,
          });
          return;
        }

        // 4. Tour card / detail click
        // Tour links are locale-prefixed (/en/tours/<slug>).
        const tourMatch = href.match(/^(?:\/[a-z]{2})?\/tours\/([^/?#]+)/);
        if (tourMatch) {
          trackEvent("view_tour_click", {
            targetTour: tourMatch[1],
            label: trackLabel,
          });
          return;
        }

        // 5. Booking button click
        if (target.classList.contains("book-btn") || BOOK_LABEL.test(trackLabel)) {
          trackEvent("click_book_button", {
            label: trackLabel,
            page: window.location.pathname,
          });
          return;
        }
      } catch (err) {
        // Silently pass
      }
    };

    document.addEventListener("click", handleGlobalClick, { passive: true });
    return () => {
      document.removeEventListener("click", handleGlobalClick);
    };
  }, []);

  // consent is null until the page has hydrated, so the server renders nothing.
  if (consent !== "granted" || inAdmin || !mayTrack()) return null;
  return TRACKER_SCRIPTS.map(({ id, src }) => <Script key={id} id={id} src={src} strategy="lazyOnload" />);
}
