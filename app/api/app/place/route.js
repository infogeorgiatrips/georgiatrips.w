import { NextResponse } from "next/server";
import { getCachedPlaceBySlugOrId } from "../../../lib/server/cachedData";
import { APP_CACHE, appPlace, appLanguage } from "../../../lib/server/appPayload";

// One place for the Android app: GET ?id=<slug or id>&lang=ka.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  const lang = appLanguage(searchParams.get("lang"));
  if (!id || id.length > 200) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const item = await getCachedPlaceBySlugOrId(id);
    if (!item) return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });
    return NextResponse.json({ place: appPlace(item, lang) }, { headers: APP_CACHE });
  } catch (err) {
    console.error("[api/app/place]", err?.message || err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
