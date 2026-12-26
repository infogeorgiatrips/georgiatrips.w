import React, { Suspense } from "react";
import { jsonLdHtml } from "../../lib/jsonLd";
import { asLocalizedText } from "../../lib/toursFirestore";
import { getCachedTours, serializeForClient } from "../../lib/server/cachedData";
import { tourCardPayload } from "../../lib/server/clientPayload";
import ToursCatalogClient from "../../components/tours/ToursCatalogClient";
import { headerPhoto, routePhotos } from "../../lib/seasonPhotos";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import { tourPath } from "../../lib/slugs";
import { toMetaDescription } from "../../lib/seo/titles";
import "./tours.css";

const COPY = {
  ka: { title: "ყველა ტური საქართველოში: ჯგუფური და ინდივიდუალური | GeorgiaTrips", description: "ჯგუფური და ინდივიდუალური ტურები ბათუმიდან ფასებითა და თარიღებით: მთიანი აჭარა, გოდერძი, მარტვილი, პრომეთეს მღვიმე, ვარძია, გომის მთა. გადახდა ტურის დღეს.", home: "მთავარი", crumb: "ტურები" },
  en: { title: "All Tours in Georgia: Group & Private, with Prices | GeorgiaTrips", description: "Group and private tours from Batumi with dates and prices: mountainous Adjara, Goderdzi, Martvili Canyon, Prometheus Cave, Vardzia, Gomis Mta. Pay on the day.", home: "Home", crumb: "Tours" },
  ru: { title: "Все туры по Грузии: групповые и индивидуальные | GeorgiaTrips", description: "Групповые и индивидуальные туры из Батуми с датами и ценами: горная Аджария, Годердзи, Мартвильский каньон, пещера Прометея, Вардзия. Оплата в день тура.", home: "Главная", crumb: "Туры" },
  tr: { title: "Gürcistan'daki Tüm Turlar: Grup ve Özel Tur | GeorgiaTrips", description: "Batum çıkışlı grup turları ve özel turlar, tarih ve fiyatlarıyla: dağlık Acara, Goderdzi, Martvili Kanyonu, Prometheus Mağarası, Vardzia. Ödeme tur günü.", home: "Ana Sayfa", crumb: "Turlar" },
  ar: { title: "كل الجولات في جورجيا: جماعية وخاصة بالأسعار | GeorgiaTrips", description: "جولات جماعية وخاصة من باتومي بالتواريخ والأسعار: أدجارا الجبلية وغوديردزي ووادي مارتفيلي وكهف بروميثيوس وفاردزيا. الدفع يوم الجولة.", home: "الرئيسية", crumb: "الجولات" },
};

// Prices are numbers in Firestore but can be strings like "₾100/კაცი" in older
// records; only a real, positive price is published as an Offer.
function offerPrice(tour) {
  const raw = tour?.priceGroup ?? tour?.pricePrivate ?? "";
  return Number(String(raw).match(/\d+(?:\.\d+)?/)?.[0]) || 0;
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const c = COPY[lang] || COPY.en;
  return buildLocalizedMetadata({ path: "/tours", lang, title: c.title, description: c.description, image: "/hero.webp" });
}

export default async function ToursPage({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const rawTours = await getCachedTours();
  // Cards, filters and text search read only these fields (see clientPayload.js).
  const tours = (serializeForClient(rawTours) || []).map((tour) => tourCardPayload(tour, lang, { search: true }));
  const c = COPY[lang] || COPY.en;

  // JSON-LD: the catalog as an ItemList, plus the breadcrumb trail the other
  // listing pages already publish.
  const itemList = {
    "@type": "ItemList",
    "@id": `${SITE_URL}/${lang}/tours#catalog`,
    "name": c.title,
    "description": c.description,
    "numberOfItems": (tours || []).length,
    "itemListElement": (tours || []).slice(0, 20).map((tour, index) => {
      const title = asLocalizedText(tour.title, lang) || asLocalizedText(tour.title, "ka") || tour.title;
      const desc = asLocalizedText(tour.desc, lang) || asLocalizedText(tour.desc, "ka") || tour.desc;
      return {
        "@type": "ListItem",
        "position": index + 1,
        "item": {
          "@type": "TouristTrip",
          "name": title,
          // Short here (this list is on every read of the page); in full on the tour's own page.
          "description": toMetaDescription(desc),
          "image": tour.img || `${SITE_URL}/hero.webp`,
          "url": `${SITE_URL}/${lang}${tourPath(tour)}`,
          // Only a real price is published; "0" would advertise a free tour.
          ...(offerPrice(tour) > 0
            ? { "offers": { "@type": "Offer", "price": offerPrice(tour), "priceCurrency": "GEL" } }
            : {}),
        },
      };
    }),
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      itemList,
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}/${lang}/tours#breadcrumbs`,
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": c.home, "item": `${SITE_URL}/${lang}` },
          { "@type": "ListItem", "position": 2, "name": c.crumb, "item": `${SITE_URL}/${lang}/tours` },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
      />
      <Suspense fallback={<div style={{ padding: "4rem", textAlign: "center", color: "#0c2740" }}>...</div>}>
        <ToursCatalogClient heroImage={headerPhoto("tours")} routePhotos={routePhotos()} initialTours={tours} />
      </Suspense>
    </>
  );
}
