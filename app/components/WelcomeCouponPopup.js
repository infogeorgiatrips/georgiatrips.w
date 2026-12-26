"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "../lib/AuthContext";
import { useCoupon } from "../lib/CouponContext";
import { CONSENT_EVENT, readConsent } from "../lib/consent";
import CouponTicket from "./CouponTicket";

const CLAIMED_KEY = "gt_welcome_ip_claimed";

// Whether this visitor's IP already took the coupon. Asked once per tab (the
// answer cannot change while they browse), and only when the pop-up is about to
// open: each check is a server call, and it used to run for every visitor and
// bot on their first page, the site's most expensive function (2026-12).
async function alreadyClaimed() {
  let claimed = null;
  try {
    claimed = sessionStorage.getItem(CLAIMED_KEY);
  } catch (_) {}
  if (claimed === null) {
    const res = await fetch("/api/coupons/welcome");
    claimed = res.ok && (await res.json()).claimed ? "1" : "0";
    try {
      sessionStorage.setItem(CLAIMED_KEY, claimed);
    } catch (_) {}
  }
  return claimed === "1";
}

// Welcome coupon for visitors who are not signed in.
//
// The previous version showed a 30-minute countdown that silently restarted
// whenever it reached zero — a fake deadline. The offer itself is real (10%
// WELCOME10), so it stays, but without invented urgency. It also no longer
// appears on tour pages, where it covered the booking form mid-decision.
export default function WelcomeCouponPopup() {
  const { user } = useAuth() ?? {};
  const { claimWelcomeCoupon } = useCoupon();
  const router = useRouter();
  const pathname = usePathname() || "";

  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const suppressed =
      user ||
      pathname.startsWith("/admin") ||
      pathname.startsWith("/login") ||
      pathname.startsWith("/booking") ||
      /^\/[a-z]{2}\/tours\/[^/]+/.test(pathname);
    if (suppressed) {
      setIsOpen(false);
      return undefined;
    }

    try {
      if (sessionStorage.getItem("gt_welcome_popup_dismissed") === "true") return undefined;
      localStorage.removeItem("gt_urgency_timer_start");
    } catch (_) {}

    let cancelled = false;
    let timer = 0;

    const show = (delayMs) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try {
          if (!(await alreadyClaimed()) && !cancelled) setIsOpen(true);
        } catch (err) {
          console.warn("Coupon popup error:", err);
        }
      }, delayMs);
    };

    const onConsent = () => {
      window.removeEventListener(CONSENT_EVENT, onConsent);
      show(1500);
    };

    // Never on top of the cookie banner: if it is still open, wait until the
    // visitor answers it, then show the coupon shortly after.
    if (readConsent()) show(6000);
    else window.addEventListener(CONSENT_EVENT, onConsent);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener(CONSENT_EVENT, onConsent);
    };
  }, [user, pathname]);

  const handleClose = (event) => {
    event?.stopPropagation?.();
    setIsOpen(false);
    try {
      sessionStorage.setItem("gt_welcome_popup_dismissed", "true");
    } catch (_) {}
  };

  const handleClaim = (event) => {
    event?.stopPropagation?.();
    claimWelcomeCoupon();
    handleClose();
    fetch("/api/coupons/welcome", { method: "POST", keepalive: true }).catch(() => {});
    router.push("/login?tab=signup");
  };

  if (!isOpen || user) return null;

  return (
    <div className="gt-floating-coupon-widget" aria-live="polite">
      <CouponTicket
        code="WELCOME10"
        discountPercent={10}
        isUsed={false}
        compact
        showCopy
        showUseBtn
        onClose={handleClose}
        onUse={handleClaim}
      />
    </div>
  );
}
