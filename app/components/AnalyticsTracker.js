"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { trackEvent, isTrackingDisabled } from "../lib/analytics";
import { captureMarketingParams } from "../lib/utmTracker";

export default function AnalyticsTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFirstMount = useRef(true);

  // ── Track Page Changes ───────────────────────────────────
  useEffect(() => {
    // Capture any incoming marketing parameters (UTM & fbclid)
    captureMarketingParams();

    // Don't track admin panel visits to avoid polluting visitor analytics
    // nor the team's own devices (marked from the admin panel).
    if ((pathname && pathname.startsWith("/admin")) || isTrackingDisabled()) {
      return;
    }

    // Meta Pixel: Dispatch PageView on subsequent SPA route navigations
    if (isFirstMount.current) {
      isFirstMount.current = false;
    } else {
      if (typeof window !== "undefined" && window.fbq) {
        window.fbq("track", "PageView");
      }
    }
  }, [pathname, searchParams]);

  // ── Global Smart Click Interceptor ─────────────────────────
  // Automatically captures WhatsApp, Call, Tour clicks without manual wiring
  useEffect(() => {
    const handleGlobalClick = (e) => {
      try {
        const target = e.target.closest("a, button, [data-track-action]");
        if (!target) return;

        const href = target.getAttribute("href") || "";
        const trackAction = target.getAttribute("data-track-action");
        const trackLabel = target.getAttribute("data-track-label") || target.innerText?.trim() || "";

        // 1. Explicit data-track-action
        if (trackAction) {
          trackEvent(trackAction, { label: trackLabel, href });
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
            href,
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
        if (
          target.classList.contains("book-btn") ||
          trackLabel.toLowerCase().includes("book") ||
          trackLabel.toLowerCase().includes("დაჯავშნ") ||
          trackLabel.toLowerCase().includes("забронировать")
        ) {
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

  return null;
}
