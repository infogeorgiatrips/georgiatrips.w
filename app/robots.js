import { SITE_URL } from "./lib/siteConfig";
import { BLOCKED_BOTS } from "./lib/security";

export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /login, /booking and /coupons are deliberately not blocked: they carry
        // a noindex tag, which Google can only see if it is allowed to crawl them.
        disallow: ["/admin", "/admin/", "/api/"],
      },
      {
        // SEO-tool and AI-training crawlers the site never wants (the same list
        // proxy.js answers with 403). Those that obey robots.txt stop sending
        // requests at all, which saves CDN requests and data transfer; search
        // engines and AI search assistants are not on the list.
        // (User-agent matching in robots.txt is case-insensitive.)
        userAgent: BLOCKED_BOTS,
        disallow: "/",
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
