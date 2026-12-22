"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Navbar from "../Navbar";
import Footer from "../Footer";
import PageHero from "../PageHero";
import { ClockIcon, WhatsAppIcon } from "../Icons";
import { interpolate } from "../../lib/i18n/translateCore";
import { whatsappHref } from "../../lib/shared";
import { formatRegionName } from "../../lib/placesMeta";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { asLocalizedText, translateDuration } from "../../lib/toursShared";
import { getLocalizedHref } from "../../lib/siteConfig";
import { placePath, tourPath } from "../../lib/slugs";
import "../../[locale]/places/places.css";

function SmallPlaceCard({ place, lang }) {
  const title = asLocalizedText(place.title, lang);
  return (
    <Link href={getLocalizedHref(placePath(place), lang)} className="place-card" prefetch={false}>
      <div className="place-card-media">
        <Image src={place.img} alt={title} fill sizes="(max-width: 680px) 78vw, 33vw" style={{ objectFit: "cover" }} />
      </div>
      <h3>{title}</h3>
      <span className="place-card-region">{formatRegionName(asLocalizedText(place.region, lang), lang)}</span>
    </Link>
  );
}

function RelatedSection({ title, link = null, tone = "white", children }) {
  return (
    <section className={`gt-section gt-section--${tone}`}>
      <div className="gt-container">
        <div className="gt-section-head gt-section-head--split">
          <h2 className="gt-h2">{title}</h2>
          {link}
        </div>
        <div className="place-related-grid">{children}</div>
      </div>
    </section>
  );
}

export default function PlaceDetailClient({ initialPlace = null, initialAllPlaces = [], initialTours = [], transfers = null }) {
  const { t, lang } = useLanguage();
  const [place] = useState(initialPlace);
  const [all] = useState(initialAllPlaces);

  // Tours whose itinerary really stops here: a route from "what is this place"
  // to "how do I get there with you", and a crawl path between the two page types.
  const toursHere = useMemo(
    () =>
      place
        ? (initialTours || [])
            .filter((tour) => (tour.itinerary || []).some((stop) => stop?.placeId === place.id))
            .slice(0, 3)
        : [],
    [initialTours, place]
  );

  const similar = useMemo(() => place ? all.filter((item) => item.id !== place.id && item.region === place.region).slice(0, 3) : [], [all, place]);
  const popular = useMemo(() => place ? all.filter((item) => item.id !== place.id && item.isPopular).slice(0, 3) : [], [all, place]);

  if (!place) {
    return (
      <div className="places-page">
        <Navbar active="places" />
        <main className="place-detail-state">
          <h1>{t("placeDetail.notFoundTitle")}</h1>
          <Link href={getLocalizedHref("/places", lang)}>{t("placeDetail.notFoundBtn")}</Link>
        </main>
        <Footer />
      </div>
    );
  }

  // The admin's gallery sometimes holds the same photo twice.
  const gallery = [...new Set(place.gallery || [])];
  const title = asLocalizedText(place.title, lang);
  const region = formatRegionName(asLocalizedText(place.region, lang), lang);

  return (
    <div className="places-page">
      <Navbar active="places" />
      <main>
        <PageHero title={title} subtitle={region} image={place.img} alt={title}>
          <div className="place-hero-actions">
            {toursHere.length > 0 ? (
              <a href="#tours-here" className="gt-btn gt-btn--cta gt-btn--lg">{t("placeDetail.toursHereTitle")}</a>
            ) : (
              <Link href={getLocalizedHref("/#plan", lang)} className="gt-btn gt-btn--cta gt-btn--lg" prefetch={false}>{t("homepage.finalPlan")}</Link>
            )}
          </div>
        </PageHero>

        <section className="place-detail-body">
          <div className="gt-container place-detail-layout">
            <article className="place-detail-main">
              <Link href={getLocalizedHref("/places", lang)} className="gt-link place-back-link" prefetch={false}>{t("placeDetail.backAll")}</Link>
              <h2 className="gt-h2">{t("placeDetail.aboutTitle")}</h2>
              <p className="place-detail-copy">{asLocalizedText(place.desc, lang)}</p>
              {transfers}
            </article>
            {/* The way from "what is this place" to "take me there". */}
            <aside className="place-detail-aside">
              <h2>{t("homepage.finalPlan")}</h2>
              <p>{t("homepage.finalText")}</p>
              <Link href={getLocalizedHref("/#plan", lang)} className="gt-btn gt-btn--blue gt-btn--block" prefetch={false}>{t("homepage.finalPlan")}</Link>
              <a href={whatsappHref(interpolate(t("homepage.destWa"), { place: title }))} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa gt-btn--block">
                <WhatsAppIcon size={18} />
                {t("site.chatWhatsapp")}
              </a>
            </aside>
          </div>
          {gallery.length > 0 && (
            <div className="gt-container">
              <div className="place-gallery">
                {gallery.map((image, index) => (
                  <Image
                    key={`${image}-${index}`}
                    src={image}
                    alt={`${title} ${index + 1}`}
                    width={900}
                    height={600}
                    sizes={gallery.length === 1 ? "(max-width: 1320px) 100vw, 1256px" : "(max-width: 640px) 100vw, 50vw"}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {toursHere.length > 0 && (
          <div id="tours-here" className="place-anchor">
            <RelatedSection
              tone="mist"
              title={t("placeDetail.toursHereTitle")}
              link={<Link href={getLocalizedHref("/tours", lang)} className="gt-link" prefetch={false}>{t("placeDetail.viewAll")}</Link>}
            >
              {toursHere.map((tour) => (
                <Link key={tour.id} href={getLocalizedHref(tourPath(tour), lang)} className="place-card place-card--tour" prefetch={false}>
                  <div className="place-card-media">
                    <Image src={tour.img || "/hero.webp"} alt={asLocalizedText(tour.title, lang)} fill sizes="(max-width: 680px) 78vw, 33vw" style={{ objectFit: "cover" }} />
                  </div>
                  <h3>{asLocalizedText(tour.title, lang)}</h3>
                  <span className="place-card-region"><ClockIcon size={16} />{translateDuration(tour.duration, lang)}</span>
                </Link>
              ))}
            </RelatedSection>
          </div>
        )}

        {similar.length > 0 && (
          <RelatedSection
            title={t("placeDetail.similarTitle")}
            link={<Link href={getLocalizedHref(`/places?region=${encodeURIComponent(place.region)}`, lang)} className="gt-link" prefetch={false}>{t("placeDetail.viewAll")}</Link>}
          >
            {similar.map((item) => <SmallPlaceCard key={item.id} place={item} lang={lang} />)}
          </RelatedSection>
        )}

        {popular.length > 0 && (
          <RelatedSection tone="mist" title={t("placeDetail.mostPopularTitle")}>
            {popular.map((item) => <SmallPlaceCard key={item.id} place={item} lang={lang} />)}
          </RelatedSection>
        )}
      </main>
      <Footer />
    </div>
  );
}
