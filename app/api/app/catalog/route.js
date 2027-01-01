import { NextResponse } from "next/server";
import { getCachedHotels, getCachedPlaces, getCachedReviews, getCachedTours } from "../../../lib/server/cachedData";
import { APP_CACHE, RUB_RATE, appHotel, appLanguage, appPlaceCard, appTourCard } from "../../../lib/server/appPayload";
import { visibleReviews } from "../../../components/site/ReviewsSection";
import { TRANSFER_LOCATIONS } from "../../../lib/transfers/routeCalculator";
import { CURRENCY_RATES } from "../../../lib/currency/rates";
import { translate } from "../../../lib/i18n/translate";

// Everything the Android app's lists need, in one request: GET ?lang=ka.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const lang = appLanguage(new URL(request.url).searchParams.get("lang"));
  try {
    const [tours, places, hotels, reviews] = await Promise.all([
      getCachedTours(), getCachedPlaces(), getCachedHotels(), getCachedReviews(),
    ]);
    const badges = translate(lang, "tourBadges");
    return NextResponse.json({
      tours: (tours || []).map((tour) => appTourCard(tour, lang, places, badges)).filter(Boolean),
      places: (places || []).map((place) => appPlaceCard(place, lang)),
      hotels: (hotels || []).map((hotel) => appHotel(hotel, lang)),
      reviews: visibleReviews(reviews, 12).map(({ id, name, rating, text, source }) => ({ id, name, rating: Number(rating), text, source: source || "" })),
      locations: TRANSFER_LOCATIONS.map(({ id, category, icon, lat, lng, names }) => ({ id, category, icon, lat, lng, name: names[lang] || names.en })),
      rates: { ...Object.fromEntries(Object.values(CURRENCY_RATES).map(({ code, rate }) => [code, rate])), RUB: RUB_RATE },
    }, { headers: APP_CACHE });
  } catch (err) {
    console.error("[api/app/catalog]", err?.message || err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
