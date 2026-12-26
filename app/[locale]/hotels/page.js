import React, { Suspense } from "react";
import { jsonLdHtml } from "../../lib/jsonLd";
import { hotelCardPayload } from "../../lib/server/clientPayload";
import { getCachedHotels } from "../../lib/server/cachedData";
import { asLocalizedText } from "../../lib/toursFirestore";
import HotelsCatalogClient from "../../components/hotels/HotelsCatalogClient";
import { hotelsPhoto } from "../../lib/seasonPhotos";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import "./hotels.css";

// The page is about hotels in Georgia; the ones listed so far are in Batumi,
// so the descriptions name them there.
const COPY = {
  ka: { title: "სასტუმროები საქართველოში: ჩვენი რჩეული | GeorgiaTrips", description: "ადგილობრივი გუნდის რჩეული სასტუმროები საქართველოში. ბათუმში: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms და სხვა. აღწერა, ფოტოები და დაჯავშნის ბმულები.", home: "მთავარი", crumb: "სასტუმროები" },
  en: { title: "Hotels in Georgia Picked by a Local Team | GeorgiaTrips", description: "Hotels in Georgia picked by a local team. In Batumi: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms and more, with photos and booking links.", home: "Home", crumb: "Hotels" },
  ru: { title: "Отели в Грузии: выбор местной команды | GeorgiaTrips", description: "Отели в Грузии, которые выбрала местная команда. В Батуми: Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms и другие. Фото и ссылки на бронирование.", home: "Главная", crumb: "Отели" },
  tr: { title: "Gürcistan Otelleri: Yerel Ekibin Seçimi | GeorgiaTrips", description: "Yerel ekibin seçtiği Gürcistan otelleri. Batum'da Hilton, Sheraton, Radisson Blu, Le Meridien, Rooms ve diğerleri; fotoğraf ve rezervasyon bağlantılarıyla.", home: "Ana Sayfa", crumb: "Oteller" },
  ar: { title: "فنادق في جورجيا من اختيار فريق محلي | GeorgiaTrips", description: "فنادق في جورجيا من اختيار فريق محلي. في باتومي: هيلتون وشيراتون وراديسون بلو ولو ميريديان ورومز وغيرها، مع الصور وروابط الحجز.", home: "الرئيسية", crumb: "الفنادق" },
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
        <HotelsCatalogClient photo={hotelsPhoto()} initialHotels={(hotels || []).map((hotel) => hotelCardPayload(hotel, lang))} />
      </Suspense>
    </>
  );
}
