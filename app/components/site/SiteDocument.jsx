// The shared <html> document for every root layout: app/[locale]/layout.js
// (public, statically rendered pages) and the account/admin root layouts.
// It must not read cookies() or headers(): that would make every public page
// render dynamically on each request.
import { Suspense } from "react";
import Script from "next/script";
import "../../styles/fonts.css";
import "../../globals.css";
import "../../coupon.css";
import "../../styles/site.css";
import "../../styles/chrome.css";
import "../../styles/datepicker.css";
import "../../styles/page-hero.css";
import "../../styles/motion.css";
import { AuthProvider } from "../../lib/AuthContext";
import { LanguageProvider } from "../../lib/i18n/LanguageContext";
import { CurrencyProvider } from "../../lib/currency/CurrencyContext";
import { CouponProvider } from "../../lib/CouponContext";
import { isRtlLanguage } from "../../lib/i18n/locale";
import CookieConsent from "../CookieConsent";
import AnalyticsTracker from "../AnalyticsTracker";
import WelcomeCouponPopup from "../WelcomeCouponPopup";
import ScrollReveal from "./ScrollReveal";
import HeadScripts from "./HeadScripts";
import SeasonalEffects from "./SeasonalEffects";

// Fonts are self-hosted (styles/fonts.css, files in public/fonts). Only the
// files the page's own language needs are preloaded, so a reload doesn't swap
// from a fallback font and an English page doesn't fetch 107 KB of Georgian
// ones before its photo. Any other file loads when a page uses its letters
// (unicode-range). Arabic is not preloaded: 166 KB would delay the hero image.
const PRELOAD_FONTS = {
  ka: ["noto-sans-georgian-2", "noto-serif-georgian-1", "playfair-display-4"],
  en: ["noto-sans-georgian-7", "playfair-display-4"],
  tr: ["noto-sans-georgian-7", "playfair-display-4"],
  ru: ["playfair-display-1"],
  ar: [],
};

export default function SiteDocument({ lang, children }) {
  return (
    <html
      suppressHydrationWarning
      lang={lang}
      dir={isRtlLanguage(lang) ? "rtl" : "ltr"}
    >
      <head>
        <HeadScripts />
        {(PRELOAD_FONTS[lang] || PRELOAD_FONTS.ka).map((f) => (
          <link key={f} rel="preload" href={`/fonts/${f}.woff2`} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="preconnect" href="https://res.cloudinary.com" />
        <meta name="msvalidate.01" content="6176E8337649B075BA1BC245892D743E" />
      </head>
      <body>
        <LanguageProvider initialLang={lang}>
          <CurrencyProvider>
            <AuthProvider>
              <CouponProvider>
                {children}
                <Suspense fallback={null}>
                  <AnalyticsTracker />
                </Suspense>
                <CookieConsent />
                <WelcomeCouponPopup />
                <Suspense fallback={null}>
                  <ScrollReveal />
                </Suspense>
                <SeasonalEffects />
              </CouponProvider>
            </AuthProvider>
          </CurrencyProvider>
        </LanguageProvider>

        {/* The service worker caches /_next/static files. In development those
            file names do not change when their content does, so it would keep
            serving stale CSS/JS: register it only in production, and remove
            any earlier registration (and its cache) during development. */}
        <Script id="register-sw" strategy="afterInteractive">
          {process.env.NODE_ENV === "production"
            ? `
            if ('serviceWorker' in navigator) {
              window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').catch(function() {});
              });
            }
          `
            : `
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistrations().then(function(list) {
                list.forEach(function(r) { r.unregister(); });
              });
              if (window.caches) {
                caches.keys().then(function(keys) {
                  keys.forEach(function(k) { if (k.indexOf('georgiatrips') === 0) caches.delete(k); });
                });
              }
            }
          `}
        </Script>
      </body>
    </html>
  );
}
