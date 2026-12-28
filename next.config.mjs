const CANONICAL_HOST = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.georgiatrips.ge").host;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Performance optimizations
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,

  // Ties the browser's code to the deployment that served it. After a deploy,
  // a page opened earlier does a full reload on its next navigation instead of
  // requesting code files the new deployment no longer has, which crashed it
  // into the error page. Vercel provides both variables; locally it is unset.
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || undefined,

  // Google Business place ID (not a secret — it is in every Maps link) for
  // the review link the admin sends customers after a trip.
  env: {
    NEXT_PUBLIC_GOOGLE_REVIEW_PLACE_ID: process.env.GOOGLE_PLACE_ID || "",
  },

  // Page changes switch instantly: the owner found the crossfade distracting.
  experimental: {
    // app/global-not-found.js: there are several root layouts ([locale],
    // admin, login, booking, coupons), so no single one can host the 404.
    globalNotFound: true,
  },

  // Serve responsive AVIF/WebP variants for next/image. Cloudinary originals
  // are already compressed on upload; Next additionally prevents phones from
  // downloading desktop-sized files for cards and galleries.
  images: {
    // Our own loader: Vercel's optimizer answers 402 once the plan's monthly
    // quota is spent, which blanked uncached photos site-wide (2026-10).
    loader: "custom",
    loaderFile: "./app/lib/imageLoader.js",
    formats: ["image/avif", "image/webp"],
    // Capped at 2560px: full-bleed heroes sit under a dark scrim, so 3840px
    // variants (8MB+ of source detail) only cost LCP on high-DPR screens.
    // Every width is one more URL per photo in every page (750 and 1600 were
    // dropped 2026-12: page size is what Vercel's ISR reads are billed by).
    deviceSizes: [640, 828, 1080, 1200, 1920, 2560],
    // Next 16 requires an explicit allowlist; 60 is used for scrimmed heroes.
    qualities: [60, 75],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Only hosts the site really serves images from. A wildcard let anyone
    // use /_next/image as a free image proxy billed to this project.
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "**.googleusercontent.com" },
      { protocol: "https", hostname: "www.georgiatrips.ge" },
    ],
  },
  async headers() {
    return [
      {
        // Files in /public keep their names when replaced, so they get a
        // month of browser caching (rename a file when its content changes).
        source: "/:file*.:ext(webp|avif|jpg|jpeg|png|svg|ico|woff2)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
        ],
      },
      {
        // The service worker must always be revalidated to pick up updates.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        // Only the production domain may be indexed: preview deployments and
        // *.vercel.app aliases serve the same content. Set here rather than in
        // proxy.js, so it costs no function invocation.
        source: "/:path*",
        missing: [{ type: "host", value: CANONICAL_HOST }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // API answers are data, never pages to index (search engines that
        // follow a link to one would otherwise list raw JSON).
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      ...["search", "date"].map((param) => ({
        // Catalog URLs carrying a free-text search or a specific date are
        // internal search results, which Google asks to keep out of its index.
        // Facets such as ?destination= are left to the pages' canonical tag.
        source: "/:locale(ka|en|ru|tr|ar)/:path*",
        has: [{ type: "query", key: param }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      })),
      {
        // Baseline hygiene headers. Referrer-Policy keeps the full URL on
        // same-origin navigations (analytics) while sending only the origin
        // to third parties, which is also what Google recommends.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // No other site may show these pages in a frame (clickjacking). Our
          // own /__/auth sign-in iframe is same-origin, so it still loads.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // HTTPS only (Vercel sends this too on its own domains).
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          // Browser features the site never uses stay off; the transfer map
          // may ask for the visitor's location on our own pages only.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), payment=(), usb=(), interest-cohort=(), geolocation=(self)",
          },
          // A CSP without script-src: the pages are statically cached, so a
          // per-request nonce would mean per-request rendering (Vercel cost).
          // These directives block <base> hijacking, plugins, framing and
          // mixed content without touching analytics, Firebase or Turnstile.
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests",
          },
        ],
      },
      {
        // Isolates the window from pages it opens, but keeps the Google /
        // Facebook sign-in pop-ups working. Never on /__/auth: that page is the
        // pop-up itself. With this header on it, the browser cuts the pop-up
        // off from the login page the moment it goes on to Google or Facebook,
        // and Firebase reports "sign-in cancelled" (auth/popup-closed-by-user).
        source: "/((?!__/).*)",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }],
      },
    ];
  },
  // Firebase sign-in helper pages, served from our own domain. Safari and
  // Chrome block the storage the redirect flow shares with
  // georgiatripsge.firebaseapp.com, so on phones the handler has to live on
  // the same site. Only used once NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN points here.
  async rewrites() {
    return [
      { source: "/__/auth/:path*", destination: "https://georgiatripsge.firebaseapp.com/__/auth/:path*" },
      { source: "/__/firebase/:path*", destination: "https://georgiatripsge.firebaseapp.com/__/firebase/:path*" },
    ];
  },
  async redirects() {
    return [
      // The pre-migration static site lived on .html URLs. Google still lists
      // some of them (e.g. /about.html) and any old inbound link points there,
      // but they now 404 — the proxy skips paths containing a dot. These send
      // that traffic and link equity to the closest current page. English,
      // because the old static pages were English.
      { source: '/index.html', destination: '/en', permanent: true },
      { source: '/about.html', destination: '/en', permanent: true },
      { source: '/contact.html', destination: '/en', permanent: true },
      { source: '/tours.html', destination: '/en/tours', permanent: true },
      { source: '/tour.html', destination: '/en/tours', permanent: true },
      { source: '/services.html', destination: '/en/tours', permanent: true },
      { source: '/gallery.html', destination: '/en/places', permanent: true },
      { source: '/blog.html', destination: '/en/posts', permanent: true },
      { source: '/transfer.html', destination: '/en/transfers', permanent: true },
      { source: '/transfers.html', destination: '/en/transfers', permanent: true },
      { source: '/hotels.html', destination: '/en/hotels', permanent: true },
      // Anything else ending in .html: the homepage beats a 404.
      { source: '/:legacy*.html', destination: '/en', permanent: true },
      {
        source: '/transport',
        // Straight to the final URL: /transfers would redirect again to /ka/transfers.
        destination: '/ka/transfers',
        permanent: true,
      },
      {
        source: '/profile',
        destination: '/login',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
