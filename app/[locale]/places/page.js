import React, { Suspense } from "react";
import { jsonLdHtml } from "../../lib/jsonLd";
import { getCachedPlaces } from "../../lib/server/cachedData";
import { placeCardPayload } from "../../lib/server/clientPayload";
import { asLocalizedText } from "../../lib/toursFirestore";
import PlacesCatalogClient from "../../components/places/PlacesCatalogClient";
import { headerPhoto } from "../../lib/seasonPhotos";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import { placePath } from "../../lib/slugs";
import { toMetaDescription } from "../../lib/seo/titles";
import "./places.css";

const COPY = {
  ka: { title: "ღირსშესანიშნაობები საქართველოში: 100+ ადგილი | GeorgiaTrips", description: "რა ვნახოთ საქართველოში რეგიონების მიხედვით: ბათუმი და აჭარა, თბილისი, ყაზბეგი, კახეთი, მარტვილი, ვარძია, პრომეთეს მღვიმე. ფოტოები, აღწერა და ტურები.", home: "მთავარი", crumb: "ღირსშესანიშნაობები" },
  en: { title: "100+ Places to Visit in Georgia (Country) | GeorgiaTrips", description: "What to see in Georgia, by region: Batumi and Adjara, Tbilisi, Kazbegi, Kakheti, Martvili Canyon, Vardzia, Prometheus Cave. Photos, short guides and tours.", home: "Home", crumb: "Attractions" },
  ru: { title: "Достопримечательности Грузии: 100+ мест | GeorgiaTrips", description: "Что посмотреть в Грузии по регионам: Батуми и Аджария, Тбилиси, Казбеги, Кахетия, Мартвильский каньон, Вардзия, пещера Прометея. Фото, описания и туры.", home: "Главная", crumb: "Достопримечательности" },
  tr: { title: "Gürcistan'da Gezilecek Yerler: 100+ Yer | GeorgiaTrips", description: "Bölgelere göre Gürcistan'da gezilecek yerler: Batum ve Acara, Tiflis, Kazbegi, Kaheti, Martvili Kanyonu, Vardzia, Prometheus Mağarası. Fotoğraflar ve turlar.", home: "Ana Sayfa", crumb: "Görülecek Yerler" },
  ar: { title: "الأماكن السياحية في جورجيا: أكثر من 100 مكان | GeorgiaTrips", description: "ماذا ترى في جورجيا حسب المناطق: باتومي وأدجارا وتبليسي وكازبيجي وكاخيتي ووادي مارتفيلي وفاردزيا وكهف بروميثيوس. صور ووصف مختصر وجولات.", home: "الرئيسية", crumb: "المعالم السياحية" },
};

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const c = COPY[lang] || COPY.en;
  return buildLocalizedMetadata({ path: "/places", lang, title: c.title, description: c.description, image: "/tbilisi.webp" });
}

export default async function PlacesPage({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const c = COPY[lang] || COPY.en;
  const places = await getCachedPlaces();

  const placesJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}/${lang}/places#breadcrumbs`,
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": c.home, "item": `${SITE_URL}/${lang}` },
          { "@type": "ListItem", "position": 2, "name": c.crumb, "item": `${SITE_URL}/${lang}/places` },
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/${lang}/places#list`,
        "name": c.title,
        "itemListElement": (places || []).slice(0, 30).map((place, idx) => ({
          "@type": "ListItem",
          "position": idx + 1,
          "item": {
            "@type": "TouristAttraction",
            "name": asLocalizedText(place.title, lang) || asLocalizedText(place.title, "ka") || place.title,
            // Short here (this list is on every read of the page); in full on the place's own page.
            "description": toMetaDescription(asLocalizedText(place.desc, lang) || asLocalizedText(place.desc, "ka")),
            "image": place.img || `${SITE_URL}/tbilisi.webp`,
            "url": `${SITE_URL}/${lang}${placePath(place)}`,
          },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(placesJsonLd)}
      />
      <Suspense fallback={<div className="places-state">...</div>}>
        <PlacesCatalogClient heroImage={headerPhoto("places")} initialPlaces={places.map((place) => placeCardPayload(place, lang, { search: true }))} />
      </Suspense>
    </>
  );
}
