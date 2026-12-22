import React, { Suspense } from "react";
import { jsonLdHtml } from "../../lib/jsonLd";
import { getCachedHotels } from "../../lib/server/cachedData";
import { asLocalizedText } from "../../lib/toursFirestore";
import HotelsCatalogClient from "../../components/hotels/HotelsCatalogClient";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import "./hotels.css";

// Every hotel on the page is in Batumi, so the page is about Batumi hotels.
const COPY = {
  ka: { title: "სასტუმროები ბათუმში: რჩეული 5-ვარსკვლავიანები და აპარტამენტები | GeorgiaTrips", description: "ბათუმის რჩეული სასტუმროები ზღვასთან და ძველ ქალაქში: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms და სხვა. აღწერა, ფოტოები და დაჯავშნის ბმულები.", home: "მთავარი", crumb: "სასტუმროები" },
  en: { title: "Best Hotels in Batumi: Seafront & Old Town Picks | GeorgiaTrips", description: "Hotels in Batumi picked by a local team, by the sea and in the old town: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms and more. Photos and booking links.", home: "Home", crumb: "Hotels" },
  ru: { title: "Лучшие отели Батуми у моря и в старом городе | GeorgiaTrips", description: "Отели Батуми, которые выбрала местная команда: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms и другие — у моря и в старом городе. Фото и ссылки на бронирование.", home: "Главная", crumb: "Отели" },
  tr: { title: "Batum Otelleri: Denize Yakın ve Eski Şehirde Öneriler | GeorgiaTrips", description: "Batumlu yerel ekibin seçtiği oteller: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms ve diğerleri. Deniz kenarında ve eski şehirde, fotoğraf ve rezervasyon bağlantılarıyla.", home: "Ana Sayfa", crumb: "Oteller" },
  ar: { title: "أفضل فنادق باتومي على البحر وفي المدينة القديمة | GeorgiaTrips", description: "فنادق باتومي من اختيار فريق محلي: هيلتون وشيراتون وراديسون بلو ولو ميريديان ورومز وغيرها، على البحر وفي المدينة القديمة، مع الصور وروابط الحجز.", home: "الرئيسية", crumb: "الفنادق" },
};

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const c = COPY[lang] || COPY.en;
  return buildLocalizedMetadata({ path: "/hotels", lang, title: c.title, description: c.description, image: "/villa.webp" });
}

export default async function HotelsPage({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const c = COPY[lang] || COPY.en;
  const hotels = await getCachedHotels();

  const hotelsJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}/${lang}/hotels#breadcrumbs`,
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": c.home, "item": `${SITE_URL}/${lang}` },
          { "@type": "ListItem", "position": 2, "name": c.crumb, "item": `${SITE_URL}/${lang}/hotels` },
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/${lang}/hotels#list`,
        "name": c.title,
        "itemListElement": (hotels || []).map((hotel, idx) => ({
          "@type": "ListItem",
          "position": idx + 1,
          "item": {
            "@type": "Hotel",
            "name": asLocalizedText(hotel.name, lang) || asLocalizedText(hotel.name, "ka") || hotel.name,
            "description": asLocalizedText(hotel.desc, lang) || asLocalizedText(hotel.desc, "ka") || hotel.desc,
            "image": hotel.gallery?.[0] || `${SITE_URL}/villa.webp`,
            "url": hotel.bookingUrl || `${SITE_URL}/${lang}/hotels`,
            ...(hotel.priceFrom
              ? {
                  "priceRange": `₾${hotel.priceFrom}+`,
                }
              : {}),
          },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(hotelsJsonLd)}
      />
      <Suspense fallback={<div className="hm-section"><p>...</p></div>}>
        <HotelsCatalogClient initialHotels={hotels} />
      </Suspense>
    </>
  );
}
