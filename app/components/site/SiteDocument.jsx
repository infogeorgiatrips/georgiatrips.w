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
import { getMessages } from "../../lib/i18n/translate";
import CookieConsent from "../CookieConsent";
import AnalyticsTracker from "../AnalyticsTracker";
import WelcomeCouponPopup from "../WelcomeCouponPopup";
import ScrollReveal from "./ScrollReveal";
import InlineScript from "./InlineScript";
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
        {/* Runs before the first paint: a visitor who was signed in last time sees
            their name in the header at once instead of "Login" flashing first.
            AuthProvider clears the flag if the session has ended. */}
        <InlineScript
          code={`try{if(localStorage.getItem("gt_user_logged_in")==="true"){var d=document.documentElement;d.setAttribute("data-auth","in");d.style.setProperty("--gt-user-name",JSON.stringify(localStorage.getItem("gt_user_display_name")||""))}}catch(e){}`}
        />
        {/* A site code file (/_next/static) that fails to load, typically a page
            opened before a deploy, would break the page before React's error
            screens can help: reload once instead (same key and cool-down as
            app/lib/errorRecovery.js, so a real bug can't cause a loop). */}
        <InlineScript
          code={`(function(){var K="gt-error-reload-at",C=30000,R=/ChunkLoadError|Loading (CSS )?chunk|Failed to load chunk|dynamically imported module|Importing a module script failed|Unable to preload CSS/i;function r(){try{var l=+sessionStorage.getItem(K)||0;if(Date.now()-l<C)return;sessionStorage.setItem(K,String(Date.now()))}catch(e){return}location.reload()}addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.tagName==="SCRIPT"||t.tagName==="LINK")){if(String(t.src||t.href||"").indexOf("/_next/static/")>-1)r();return}var x=e.error;if(R.test((x&&(x.name+" "+x.message))||e.message||""))r()},true);addEventListener("unhandledrejection",function(e){var x=e.reason;if(x&&R.test((x.name||"")+" "+(x.message||"")))r()})})();`}
        />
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
        <LanguageProvider initialLang={lang} messages={getMessages(lang)}>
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
