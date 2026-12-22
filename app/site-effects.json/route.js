import { getCachedSiteEffects } from "../lib/server/cachedData";
import { DEFAULT_SITE_EFFECTS } from "../lib/siteEffects";

// The seasonal effect chosen in the admin panel, read by SeasonalEffects.jsx.
// Served from the CDN and refreshed when the admin saves it. Every visitor's
// browser used to read it from Firestore itself, one billed read each. Hourly,
// so a failed read (the default: no effect) does not stay.
export const revalidate = 3600;

export async function GET() {
  const settings = await getCachedSiteEffects().catch((err) => {
    console.error("[site-effects]", err?.message || err);
    return DEFAULT_SITE_EFFECTS;
  });
  return Response.json(settings, { headers: { "X-Robots-Tag": "noindex" } });
}
