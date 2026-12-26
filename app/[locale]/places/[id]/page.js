import React, { Suspense } from "react";
import { jsonLdHtml } from "../../../lib/jsonLd";
import { notFound } from "next/navigation";
import { getCachedPlaceBySlugOrId, getCachedPlacesForRelated, getCachedToursForRelated, loadTransferPrices } from "../../../lib/server/cachedData";
import { inPageLanguage, placeCardPayload, placePagePayload } from "../../../lib/server/clientPayload";
import { getContentSlug, placePath } from "../../../lib/slugs";
import { asLocalizedText } from "../../../lib/toursFirestore";
import { formatRegionName } from "../../../lib/placesMeta";
import PlaceDetailClient from "../../../components/places/PlaceDetailClient";
import { placeTitle, toMetaDescription } from "../../../lib/seo/titles";
import { transfersForPlace } from "../../../lib/transfers/placeRoutes";
import RouteLinks from "../../../components/transfers/RouteLinks";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../../lib/siteConfig";
import "../places.css";

const BREADCRUMB_COPY = {
  ka: { home: "მთავარი", places: "ღირსშესანიშნაობები" },
  en: { home: "Home", places: "Attractions" },
  ru: { home: "Главная", places: "Достопримечательности" },
  tr: { home: "Ana Sayfa", places: "Görülecek Yerler" },
  ar: { home: "الرئيسية", places: "المعالم السياحية" },
};

// The client renders up to three "similar" and three "popular" place cards and
// three tours that stop here. Only those, with only the card fields, are sent:
// passing every place and tour made each place page ~2 MB of HTML.
const RELATED_LIMIT = 3;

function relatedPlacesFor(place, places, lang) {
  const others = (places || []).filter((item) => item?.id && item.id !== place.id);
  const similar = others.filter((item) => item.region === place.region).slice(0, RELATED_LIMIT);
  const popular = others.filter((item) => item.isPopular).slice(0, RELATED_LIMIT);
  const picked = new Map([...similar, ...popular].map((item) => [item.id, placeCardPayload(item, lang)]));
  return [...picked.values()];
}

function toursStoppingAt(place, tours, lang) {
  return (tours || [])
    .filter((tour) => (tour.itinerary || []).some((stop) => stop?.placeId === place.id))
    .slice(0, RELATED_LIMIT)
    .map((tour) => ({
      id: tour.id,
      slug: getContentSlug(tour),
      title: inPageLanguage(tour.title, lang),
      img: tour.img,
      duration: inPageLanguage(tour.duration, lang),
      itinerary: [{ placeId: place.id }],
    }));
}

// Pre-render the current places at build time; new ones render on first request.
export async function generateStaticParams() {
  const places = await getCachedPlacesForRelated().catch(() => []);
  return (places || []).filter((p) => p?.id).map((p) => ({ id: getContentSlug(p) }));
}

export async function generateMetadata({ params }) {
  const { locale, id: placeId } = await params;
  const lang = getRequestLocale(locale);
  const [place, tours] = await Promise.all([getCachedPlaceBySlugOrId(placeId), getCachedToursForRelated()]);

  if (!place) notFound();

  const title = asLocalizedText(place.title, lang) || asLocalizedText(place.title, "ka") || "Landmark in Georgia";
  const desc = asLocalizedText(place.desc, lang) || asLocalizedText(place.desc, "ka") || "Discover Georgia's most beautiful places with GeorgiaTrips.";
  const region = formatRegionName(asLocalizedText(place.region, lang) || asLocalizedText(place.region, "ka"), lang);
  const imgUrl = place.img || `${SITE_URL}/hero.webp`;

  return buildLocalizedMetadata({
    path: placePath(place),
    lang,
    title: placeTitle({
      name: title,
      region,
      lang,
      hasTours: toursStoppingAt(place, tours, lang).length > 0,
      inGeorgia: asLocalizedText(place.region, "ka") !== "თურქეთი",
    }),
    description: toMetaDescription(desc),
    image: imgUrl,
  });
}

export default async function PlaceDetailPage({ params }) {
  const { locale, id: placeId } = await params;
  const lang = getRequestLocale(locale);

  // Related copies: saving another place or a tour does not rebuild this page.
  const [places, tours] = await Promise.all([getCachedPlacesForRelated(), getCachedToursForRelated()]);
  const place = await getCachedPlaceBySlugOrId(placeId);
  if (!place) notFound();
  const pageUrl = `${SITE_URL}/${lang}${placePath(place)}`;

  const title = place ? asLocalizedText(place.title, lang) || asLocalizedText(place.title, "ka") || "Place in Georgia" : "Place";
  const desc = place ? asLocalizedText(place.desc, lang) || asLocalizedText(place.desc, "ka") || "" : "";
  const region = place ? formatRegionName(asLocalizedText(place.region, lang) || asLocalizedText(place.region, "ka"), lang) : "Georgia";
  const bc = BREADCRUMB_COPY[lang] || BREADCRUMB_COPY.en;
  const inTurkey = asLocalizedText(place.region, "ka") === "თურქეთი";
  // Prices next to the links come from the saved seasonal table.
  await loadTransferPrices();
  const transfers = transfersForPlace(place, lang);

  const jsonLd = place
    ? {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "TouristAttraction",
            "@id": `${pageUrl}#attraction`,
            "name": title,
            "description": desc,
            "url": pageUrl,
            "image": place.img || `${SITE_URL}/hero.webp`,
            "address": {
              "@type": "PostalAddress",
              "addressRegion": region,
              "addressCountry": inTurkey ? "TR" : "GE",
            },
          },
          {
            "@type": "BreadcrumbList",
            "@id": `${pageUrl}#breadcrumbs`,
            "itemListElement": [
              { "@type": "ListItem", "position": 1, "name": bc.home, "item": `${SITE_URL}/${lang}` },
              { "@type": "ListItem", "position": 2, "name": bc.places, "item": `${SITE_URL}/${lang}/places` },
              { "@type": "ListItem", "position": 3, "name": title, "item": pageUrl },
            ],
          },
        ],
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
        />
      )}
      <Suspense fallback={<div style={{ padding: "4rem", textAlign: "center", color: "#0c2740" }}>...</div>}>
        <PlaceDetailClient
          initialPlace={placePagePayload(place, lang)}
          initialAllPlaces={relatedPlacesFor(place, places, lang)}
          initialTours={toursStoppingAt(place, tours, lang)}
          transfers={transfers && (
            <div className="place-transfers">
              <h2 className="gt-h2">{transfers.title}</h2>
              <RouteLinks routes={transfers.routes} lang={lang} />
            </div>
          )}
        />
      </Suspense>
    </>
  );
}
