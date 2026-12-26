// სერვერული დაცვის უტილიტები ბოტებისა და აბუზის წინააღმდეგ

// IP-ზე დაფუძნებული rate limit. იყენებს In-Memory Map-ს.
// ყურადღება: In-Memory ლიმიტი მუშაობს ერთ ინსტანციაზე.
// მრავალ ინსტანციურ დეპლოიმენტზე გამოიყენეთ Redis ან Vercel/KV.
const WINDOW_MS = 60 * 1000; // 1 წუთიანი ფანჯარა
// Page navigations only (prefetches and static assets are not counted). Kept
// generous: users behind one office/hotel NAT share an IP, and a real visitor
// browsing several catalog pages per minute must never be blocked.
const MAX_REQUESTS_PER_WINDOW = 300; // მაქს. 300 მოთხოვნა/წუთი IP-ზე

if (!globalThis.__rateLimitStore) {
  globalThis.__rateLimitStore = new Map();
}

const MAX_TRACKED_CLIENTS = 20_000;
const CLEANUP_INTERVAL_MS = 60 * 1000;
if (!globalThis.__rateLimitLastCleanup) globalThis.__rateLimitLastCleanup = 0;

function cleanupExpiredEntries(now) {
  const store = globalThis.__rateLimitStore;
  for (const [key, entry] of store) {
    if (entry.resetAt < now) store.delete(key);
  }
}

// The client IP, as the platform saw it. www.georgiatrips.ge points straight
// at Vercel (DNS only, not proxied through Cloudflare), so a cf-connecting-ip
// header comes from the client itself: trusting it let anyone pick a fresh
// "IP" per request and walk past every rate limit. Vercel overwrites
// x-real-ip / x-forwarded-for with the real address, so those come first.
// Set TRUST_CLOUDFLARE_IP=1 only if the site is ever put behind Cloudflare's
// proxy (orange cloud).
export function getClientIp(request) {
  if (process.env.TRUST_CLOUDFLARE_IP === "1") {
    const cfIp = request.headers.get("cf-connecting-ip");
    if (cfIp) return cfIp.trim();
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  return "unknown";
}

// One structured line per security event, searchable in the Vercel logs
// ("[security]"). Logs only: no database writes, so an attack costs no quota.
// Never pass secrets, tokens or full personal data in `details`.
export function logSecurityEvent(type, request, details = {}) {
  try {
    const entry = {
      type,
      at: new Date().toISOString(),
      ip: request ? getClientIp(request) : undefined,
      path: request?.nextUrl?.pathname || (request?.url ? new URL(request.url).pathname : undefined),
      method: request?.method,
      ua: request?.headers?.get("user-agent")?.slice(0, 160) || "",
      ...details,
    };
    console.warn(`[security] ${JSON.stringify(entry)}`);
  } catch (_) {}
}

// True when a browser request comes from this site. Requests without an
// Origin header (server-to-server, curl, the mobile app) are not cross-site
// browser requests, so they pass here and are left to Turnstile/rate limits.
export function isCrossSiteRequest(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function checkRateLimit(request, { max = MAX_REQUESTS_PER_WINDOW, windowMs = WINDOW_MS, namespace = "page" } = {}) {
  const now = Date.now();
  if (now - globalThis.__rateLimitLastCleanup > CLEANUP_INTERVAL_MS) {
    cleanupExpiredEntries(now);
    globalThis.__rateLimitLastCleanup = now;
  }

  const ip = getClientIp(request);
  // Without a client IP every visitor would share one bucket, and a busy
  // minute would answer everyone with "Too many requests".
  if (ip === "unknown") {
    return { rateLimited: false, remaining: max };
  }
  const key = `rl:${namespace}:${ip}`;

  const current = globalThis.__rateLimitStore.get(key);
  if (!current || current.resetAt < now) {
    if (globalThis.__rateLimitStore.size >= MAX_TRACKED_CLIENTS) {
      return { rateLimited: false, remaining: max };
    }
    globalThis.__rateLimitStore.set(key, {
      count: 1,
      resetAt: now + windowMs,
    });
    return { rateLimited: false, remaining: max - 1 };
  }

  current.count += 1;
  if (current.count > max) {
    return {
      rateLimited: true,
      retryAfter: Math.ceil((current.resetAt - now) / 1000),
      remaining: 0,
    };
  }

  return { rateLimited: false, remaining: max - current.count };
}

// ცნობილი ბოტების სია, რომლებსაც არ ვუშვებთ. robots.txt asks them to stay
// away too (app/robots.js): proxy.js no longer runs on most pages, and a
// crawler that obeys robots.txt costs no request at all.
export const BLOCKED_BOTS = [
  "bytespider",       // ByteDance (TikTok) crawler
  "amazonbot",        // Amazon crawler
  "mj12bot",          // Majestic-12
  "dotbot",           // DotBot
  "semrushbot",       // Semrush
  "ahrefsbot",        // Ahrefs
  "sitecheckerbotcrawler", // SiteChecker
  "nimbot",           // Nimble
  "ccbot",            // Common Crawl
  "meta-externalagent",   // Meta AI training scraper
  "meta-externalfetcher", // Meta AI fetcher
  "dataforseobot",    // DataForSEO scraper
  "blexbot",          // BLEXBot
  "barkrowler",       // Babbar
  "seekport",         // Seekport
  "serpstatbot",      // Serpstat
  "serankingbacklinksbot", // SE Ranking
  "censysinspect",    // Security scanner
  "zgrab",            // Scanner
  "masscan",          // Port/HTTP scanner
];

// ძიებითი სისტემებისა და აუდიტის ბოტები, რომლებსაც ვუშვებთ
const ALLOWED_BOTS = [
  "googlebot",
  "bingbot",
  "yandex",
  "baiduspider",
  "duckduckbot",
  "facebot",
  "facebookexternalhit",
  "slurp",
  "msnbot",
  "applebot",
  "twitterbot",
  "linkedinbot",
  "pinterest",
  "petalbot",
  // Search engines of single countries: Naver (Korea), Seznam (Czechia),
  // Qwant (France), Cốc Cốc (Vietnam).
  "yeti/",
  "seznambot",
  "qwantbot",
  "coccocbot",
  "chrome-lighthouse",
  "lighthouse",
  "pagespeed",
  "insights",
  "google-inspectiontool",
  // AI search and assistant crawlers. They fetch in bursts from shared IPs,
  // so the per-IP rate limit would answer them with 429s — and a page they
  // cannot read is a page ChatGPT, Claude or Perplexity cannot recommend.
  "oai-searchbot",
  "chatgpt-user",
  "gptbot",
  "claudebot",
  "claude-searchbot",
  "claude-user",
  "perplexitybot",
  "perplexity-user",
  "duckassistbot",
];

export function detectBot(request) {
  const userAgent = (request.headers.get("user-agent") || "").toLowerCase();
  if (!userAgent) return null;

  // შევამოწმოთ დაშვებულები პირველ რიგში
  for (const bot of ALLOWED_BOTS) {
    if (userAgent.includes(bot)) return { blocked: false, name: bot };
  }

  // შევამოწმოთ დაბლოკილები
  for (const bot of BLOCKED_BOTS) {
    if (userAgent.includes(bot)) return { blocked: true, name: bot };
  }

  // ცარიელი UA ან "curl", "python-requests" და ა.შ. (მხოლოდ API-ზე შევზღუდოთ)
  const suspiciousPatterns = ["curl", "wget", "python", "requests", "scrapy", "node-fetch", "axios", "postman"];
  for (const pattern of suspiciousPatterns) {
    if (userAgent.includes(pattern)) return { blocked: false, suspicious: true, name: pattern };
  }

  return null;
}

// Force dynamic rendering-ისთვის არასტაბილურ ჰედერებზე დაფუძნებული მოთხოვნებისთვის
export function isStaticAssetRequest(request) {
  const { pathname } = request.nextUrl;
  return (
    pathname.startsWith("/_next/static") ||
    pathname.startsWith("/_next/image") ||
    pathname.startsWith("/public") ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/BingSiteAuth.xml" ||
    pathname === "/favicon.ico" ||
    (pathname.includes(".") && !pathname.endsWith("/"))
  );
}
