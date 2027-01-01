import { NextResponse } from "next/server";
import { getCachedTourBySlugOrId, getCachedPlacesForRelated } from "../../../lib/server/cachedData";
import { APP_CACHE, appTour, appLanguage } from "../../../lib/server/appPayload";
import { translate } from "../../../lib/i18n/translate";

// One tour for the Android app: GET ?id=<slug or id>&lang=ka.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  const lang = appLanguage(searchParams.get("lang"));
  if (!id || id.length > 200) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const [item, places] = await Promise.all([getCachedTourBySlugOrId(id), getCachedPlacesForRelated()]);
    if (!item) return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });
    return NextResponse.json({ tour: appTour(item, lang, places, translate(lang, "tourBadges")) }, { headers: APP_CACHE });
  } catch (err) {
    console.error("[api/app/tour]", err?.message || err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
