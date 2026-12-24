import { Fragment } from "react";
import { jsonLdHtml } from "../lib/jsonLd";
import Image from "next/image";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import TourPrice from "../components/TourPrice";
import TourGrid from "../components/site/TourGrid";
import HotOffers from "../components/site/HotOffers";
import TourWall, { PlanBand } from "../components/site/TourWall";
import TransferHall from "../components/homepage/TransferHall";
import ReviewsSection, { visibleReviews } from "../components/site/ReviewsSection";
import TripPlannerForm from "../components/homepage/TripPlannerForm";
import GeorgiaMap from "../components/homepage/GeorgiaMap";
import HeroStage from "../components/homepage/HeroStage";
import { headerPhoto, heroSlides } from "../lib/seasonPhotos";
import HashScroll from "../components/homepage/HashScroll";
import { getCachedPlaces, getCachedReviews, getCachedTours } from "../lib/server/cachedData";
import { compareRecommended, formatTourDate, isLowSeats, toTourViews } from "../lib/tourView";
import { tourPath, placePath } from "../lib/slugs";
import { getTranslator, interpolate } from "../lib/i18n/translate";
import { getLocalizedHref, getRequestLocale, SITE_URL } from "../lib/siteConfig";
import { asLocalizedText } from "../lib/toursFirestore";
import { getTourRegions } from "../lib/toursShared";
import { formatRegionName } from "../lib/placesMeta";
import { getRoutePage, quoteRoutePage, routeLabel, routePagePath } from "../lib/transfers/routePages";
import { seasonLabel } from "../lib/transfers/seasonalPrices";
import { INSTAGRAM_HANDLE, INSTAGRAM_LINK, PHONE_DISPLAY, PHONE_TEL, whatsappHref } from "../lib/shared";
import {
  ArrowRightIcon, BriefcaseIcon, CheckIcon, InstagramIcon, PhoneIcon, PlusIcon, WhatsAppIcon,
} from "../components/Icons";
import "../styles/home.css";
import "../styles/region-map.css";
import "../styles/places-spread.css";
import "../styles/plan-chat.css";
import "../styles/team.css";
import "../styles/transfer-hall.css";
import "../styles/final-sunset.css";
import "../styles/tour-card.css";

// Server-rendered homepage. Everything shown comes from Firestore (tours,
// departures, places, reviews) or from the dictionaries; nothing is invented.
// Funnel order: hero with search -> hot offers -> bookable tours -> regions
// map with the next group dates -> local team -> places on our routes -> private trip planner
// -> transfers and fleet -> reviews (only if real) -> FAQ -> final CTA.

// Transfer routes on the homepage: one airport arrival per airport, then the
// most asked-for journeys. Each links to its own page with a live price.
const HOME_ROUTES = [
  "batumi-airport-to-batumi", "kutaisi-airport-to-batumi", "tbilisi-airport-to-batumi",
  "batumi-to-tbilisi", "batumi-to-mestia", "tbilisi-airport-to-gudauri",
];

// Region code (as in the map SVG) -> region name as stored in Firestore.
const MAP_REGIONS = [
  ["GE-AJ", "აჭარა"],
  ["GE-SZ", "სამეგრელო-ზემო სვანეთი"],
  ["GE-GU", "გურია"],
  ["GE-IM", "იმერეთი"],
  ["GE-RL", "რაჭა-ლეჩხუმი და ქვემო სვანეთი"],
  ["GE-MM", "მცხეთა-მთიანეთი"],
  ["GE-SJ", "სამცხე-ჯავახეთი"],
  ["GE-SK", "შიდა ქართლი"],
  ["GE-KK", "ქვემო ქართლი"],
  ["GE-TB", "თბილისი"],
  ["GE-KA", "კახეთი"],
];

const FAQ_KEYS = [
  ["homepage.faqQ7", "homepage.faqA7"],
  ["faq.q1", "faq.a1"],
  ["faq.q3", "faq.a3"],
  ["faq.q6", "faq.a6"],
  ["homepage.faqQ8", "homepage.faqA8"],
  ["homepage.faqQ9", "homepage.faqA9"],
];

// Vehicles, photos and capacities exactly as published on the transfers page.
const FLEET = [
  { key: "sedan", img: "/fleet/sedan.webp", pax: 3, bags: 2 },
  { key: "minivan", img: "/fleet/minivan.webp", pax: 6, bags: 5 },
  { key: "jeep", img: "/fleet/jeep.webp", pax: 4, bags: 3 },
  { key: "sprinter", img: "/fleet/sprinter.webp", pax: 19, bags: 14 },
];

const kaText = (value) => (typeof value === "string" ? value : value?.ka || "");

// Dictionary strings mark the emphasised word as *word*, so each language
// keeps its own word order.
function withEmphasis(text) {
  return String(text || "")
    .split(/\*(.+?)\*/g)
    .map((part, index) => (index % 2 ? <em key={index}>{part}</em> : <Fragment key={index}>{part}</Fragment>));
}

// A line break in the hero title starts a new line, so the title breaks where
// the copy intends instead of wherever the column happens to end.
function heroTitle(text) {
  return String(text || "")
    .split("\n")
    .map((line, index) => (
      // The space keeps the last and first words of two lines apart when the
      // heading is read as plain text ("Georgia with", not "Georgiawith").
      <Fragment key={index}>{index > 0 ? " " : null}<span className="gt-hero-title-line">{withEmphasis(line.trim())}</span></Fragment>
    ));
}

export default async function HomePage({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const t = getTranslator(lang);
  const href = (path) => getLocalizedHref(path, lang);

  const [rawTours, rawPlaces, rawReviews] = await Promise.all([getCachedTours(), getCachedPlaces(), getCachedReviews()]);
  const rawList = Array.isArray(rawTours) ? rawTours : [];
  const places = Array.isArray(rawPlaces) ? rawPlaces : [];

  const tours = toTourViews(rawList, lang, places, t("tourBadges")).sort((a, b) => {
    const rec = compareRecommended(a, b);
    if (rec) return rec;
    return (a.nextDeparture?.date || "9999").localeCompare(b.nextDeparture?.date || "9999");
  });

  // A tour can cover several regions; it counts (and shows up) in each one.
  const regionsOfTour = new Map(rawList.map((raw) => [raw.id, getTourRegions(raw)]));
  const regionCounts = {};
  regionsOfTour.forEach((regions) => {
    regions.forEach((region) => {
      regionCounts[region] = (regionCounts[region] || 0) + 1;
    });
  });

  const openDepartures = (tour) => tour.departures.filter((d) => d.freeSeats === null || d.freeSeats > 0);
  const searchDepartures = tours.flatMap((tour) =>
    tour.hasGroup
      ? openDepartures(tour).flatMap((d) => (regionsOfTour.get(tour.id) || [""]).map((region) => ({ date: d.date, region })))
      : []
  );

  // The next open date of each group tour, soonest first.
  const nextDepartures = tours
    .flatMap((tour) => (tour.groupPrice ? openDepartures(tour).slice(0, 1).map((departure) => ({ tour, departure })) : []))
    .sort((a, b) => a.departure.date.localeCompare(b.departure.date))
    .slice(0, 4);

  // Tours with 2+ days (or marked multi-day) get their own homepage section.
  // Hot offers (set per tour in the admin) get their own section near the top
  // and are not repeated in the day / multi-day sections below.
  const hotTours = tours.filter((tour) => tour.isHotOffer).slice(0, 6);
  const hotIds = new Set(hotTours.map((tour) => tour.id));
  const dayTours = tours.filter((tour) => !tour.isMultiDay && !hotIds.has(tour.id));
  const multiDayTours = tours.filter((tour) => tour.isMultiDay && !hotIds.has(tour.id));
  const helpCard = (hasTours) => ({
    id: "custom-title",
    title: t(hasTours ? "homepage.customTitle" : "homepage.toursEmptyHelpTitle"),
    text: t("homepage.customText"),
    ctaLabel: t("homepage.customCta"),
    planHref: "#plan",
    waHref: generalWa,
  });

  // ---- Regions map: counts plus a few real tours and places for each region
  const toursByRegion = {};
  for (const tour of tours) {
    const regions = regionsOfTour.get(tour.id) || [];
    if (!regions.length) continue;
    const next = tour.nextDeparture
      ? interpolate(t("tourCard.nextGroup"), { date: formatTourDate(tour.nextDeparture.date, lang, { day: "numeric", month: "short" }) })
      : "";
    const entry = {
      id: tour.id,
      title: tour.title,
      img: tour.img || "",
      href: href(tourPath(tour)),
      meta: [tour.duration, next].filter(Boolean).join(" · "),
      price: tour.groupPrice || tour.privatePrice || null,
      priceLabel: t(tour.groupPrice ? "tourCard.groupShort" : "tourCard.privateShort"),
    };
    regions.forEach((region) => (toursByRegion[region] ||= []).push(entry));
  }

  const placeCounts = {};
  const placesByRegion = {};
  for (const place of places) {
    const region = kaText(place.region);
    if (!region) continue;
    placeCounts[region] = (placeCounts[region] || 0) + 1;
    if (place.img) {
      (placesByRegion[region] ||= []).push({
        id: place.id,
        title: asLocalizedText(place.title, lang),
        img: place.img,
        href: href(placePath(place)),
        popular: Boolean(place.isPopular),
      });
    }
  }

  const mapRegions = MAP_REGIONS.map(([code, region]) => {
    const name = formatRegionName(region, lang);
    const desc = t(`map.regions.${code}.desc`, "");
    const tourCount = regionCounts[region] || 0;
    return {
      code,
      name,
      desc: typeof desc === "string" ? desc : "",
      tourCount,
      placeCount: placeCounts[region] || 0,
      tours: (toursByRegion[region] || []).slice(0, 3),
      places: (placesByRegion[region] || []).sort((a, b) => Number(b.popular) - Number(a.popular)).slice(0, 4),
      href: tourCount
        ? href(`/tours?destination=${encodeURIComponent(region)}`)
        : whatsappHref(interpolate(t("homepage.destWa"), { place: name })),
    };
  }).sort((a, b) => Number(b.tourCount > 0) - Number(a.tourCount > 0));

  // ---- Places on our current routes (real itinerary stops with photos)
  const routePlaceIds = new Set(rawList.flatMap((raw) => (Array.isArray(raw.itinerary) ? raw.itinerary : []).map((s) => s?.placeId).filter(Boolean)));
  const routePlaces = places
    .filter((p) => p.img && routePlaceIds.has(p.id))
    .sort((a, b) => Number(Boolean(b.isPopular)) - Number(Boolean(a.isPopular)))
    .slice(0, 5);
  // Magazine columns: one place under the heading, then two (or one) in each of the others.
  const middleEnd = routePlaces.length > 3 ? 3 : 2;
  const spreadColumns = [routePlaces.slice(0, 1), routePlaces.slice(1, middleEnd), routePlaces.slice(middleEnd)];

  // ---- Transfers: vehicles, and each route with its fare per vehicle
  const hallVehicles = FLEET.map((v) => ({
    key: v.key,
    img: v.img,
    // "Sedan (Comfort)" -> "Sedan": the picture already shows the class.
    name: t(`transfersPage.vehicles.${v.key}.name`).replace(/\s*\(.*\)$/, ""),
    pax: interpolate(t("transfersPage.capacityPax"), { count: v.pax }),
    bags: interpolate(t("transfersPage.capacityBags"), { count: v.bags }),
  }));
  const hallQuotes = HOME_ROUTES.map(getRoutePage).filter(Boolean).map((route) => ({ route, quote: quoteRoutePage(route, lang) }));
  const hallRoutes = hallQuotes.map(({ route, quote }) => ({
    slug: route.slug,
    href: href(routePagePath(route)),
    // Without the airport codes: "(BUS)" only makes the line wrap here.
    label: routeLabel(route, lang).replace(/\s*\([^)]*\)/g, ""),
    meta: quote ? interpolate(t("homepage.hallDistance"), { km: quote.km, time: quote.duration }) : "",
    fares: quote?.fares || {},
  }));
  const hallSeason = hallQuotes.find(({ quote }) => quote?.season)?.quote.season || null;

  const reviews = visibleReviews(rawReviews);

  const faqs = FAQ_KEYS.map(([q, a]) => ({ q: t(q), a: t(a) }));
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_URL}/${lang}#faq`,
    mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.q, acceptedAnswer: { "@type": "Answer", text: faq.a } })),
  };

  const generalWa = whatsappHref(t("site.generalWa"));

  return (
    <>
      <Navbar active="home" />

      <main>
        <HashScroll />
        {/* 1. Hero: the photo fills the section behind the header; a printed card changes it */}
        <section className="gt-hero" aria-labelledby="hero-title">
          <HeroStage
            slides={heroSlides().map(({ key, ...slide }) => {
              const name = t(`homepage.heroSlide${key}`);
              return { ...slide, name, alt: interpolate(t("homepage.heroSlideAlt"), { place: name }) };
            })}
            initial={1}
            regionCounts={regionCounts}
            departures={searchDepartures}
          >
            <h1 id="hero-title" className="gt-display gt-hero-title">{heroTitle(t("homepage.heroTitle"))}</h1>
            <p className="gt-hero-lead">{t("homepage.heroLead")}</p>
            <ul className="gt-hero-assurances">
              {[4, 3, 6].map((n) => (
                <li key={n}><CheckIcon size={18} />{t(`trust.t${n}Title`)}</li>
              ))}
            </ul>
          </HeroStage>
        </section>

        {hotTours.length > 0 && (
          <section className="gt-section gt-section--mist gt-hot-section" id="hot-offers" aria-labelledby="hot-title">
            <div className="gt-container">
              <div className="gt-section-head" data-reveal>
                <h2 id="hot-title" className="gt-h2">{t(hotTours.length === 1 ? "homepage.hotTitleOne" : "homepage.hotTitle")}</h2>
                <p className="gt-lead">{t("homepage.hotLead")}</p>
              </div>
              <HotOffers tours={hotTours} lang={lang} t={t} />
            </div>
          </section>
        )}

        {/* 2. Bookable tours: day trips, then multi-day tours in their own
            section. Shown whenever there are day trips, or when there are no
            tours at all (the empty state invites a private trip instead). */}
        {(dayTours.length > 0 || (multiDayTours.length === 0 && hotTours.length === 0)) && (
        <section className="gt-section gt-section--paper gt-wall-section" id="tours" aria-labelledby="tours-title">
          <div className="gt-container">
            <div className="gt-section-head gt-section-head--split" data-reveal>
              <div>
                <h2 id="tours-title" className="gt-h2">{t(dayTours.length ? "homepage.toursTitle" : "homepage.toursEmptyTitle")}</h2>
                <p className="gt-lead">{t(dayTours.length ? "homepage.toursLead" : "homepage.toursEmptyLead")}</p>
              </div>
              {dayTours.length > 0 && (
                <Link href={href("/tours")} className="gt-link">
                  {t("homepage.toursAll")}
                  <ArrowRightIcon size={16} />
                </Link>
              )}
            </div>

            {/* The plan-a-trip band goes under the multi-day section instead
                when that one exists. The photos sit below the fold and load lazily. */}
            {dayTours.length > 0 ? (
              <>
                <TourWall tours={dayTours.slice(0, 6)} lang={lang} t={t} />
                {multiDayTours.length === 0 && <PlanBand {...helpCard(true)} />}
              </>
            ) : (
              <TourGrid lang={lang} t={t} reveal help={helpCard(false)} />
            )}
          </div>
        </section>
        )}

        {multiDayTours.length > 0 && (
          <section className="gt-section gt-section--paper" id="multiday-tours" aria-labelledby="multiday-title">
            <div className="gt-container">
              <div className="gt-section-head gt-section-head--duo" data-reveal>
                <div>
                  <h2 id="multiday-title" className="gt-h2">{t("toursPage.multiDay")}</h2>
                </div>
                <div className="gt-section-head-aside">
                  <p className="gt-lead">{t("homepage.multiDayLead")}</p>
                  <Link href={href("/tours?type=multiday")} className="gt-link">
                    {t("homepage.multiDayAll")}
                    <ArrowRightIcon size={16} />
                  </Link>
                </div>
              </div>

              <TourGrid
                items={multiDayTours.slice(0, 6).map((tour) => ({ tour }))}
                lang={lang}
                t={t}
                reveal
                help={helpCard(true)}
              />
            </div>
          </section>
        )}

        {/* 3. Regions map, then the next real group dates and prices */}
        <section className="gt-land" id="destinations" aria-labelledby="regions-title">
          <div className="gt-land-stage">
            <div className="gt-land-head">
              <h2 id="regions-title" className="gt-h2">{t("homepage.destTitle")}</h2>
              <p className="gt-lead">{t("homepage.destLead")}</p>
            </div>
            <GeorgiaMap regions={mapRegions} />
          </div>

          <div className="gt-container">
            {nextDepartures.length > 0 ? (
              <div className="gt-dates" id="departures">
                <div className="gt-dates-head">
                  <h3 className="gt-h3">{t("homepage.departuresTitle")}</h3>
                  <Link href={href("/tours?format=group")} className="gt-link" prefetch={false}>
                    {t("homepage.departuresAll")}
                    <ArrowRightIcon size={16} />
                  </Link>
                </div>
                <ul>
                  {nextDepartures.map(({ tour, departure }) => (
                    <li key={tour.id}>
                      <Link href={href(tourPath(tour))} className="gt-date" prefetch={false}>
                        <time dateTime={departure.date}>
                          <b>{formatTourDate(departure.date, lang, { day: "numeric" })}</b>{" "}
                          {formatTourDate(departure.date, lang, { month: "short" })}
                        </time>
                        <span className="gt-date-text">
                          <strong>{tour.title}</strong>
                          <small>
                            {[tour.duration, tour.regions.length > 1 ? `${tour.region} +${tour.regions.length - 1}` : tour.region].filter(Boolean).join(" · ")}
                            {isLowSeats(departure.freeSeats, tour.groupMax) && (
                              <em> · {interpolate(t("tourDetail.groupSeatsHint"), { seats: departure.freeSeats, max: tour.groupMax })}</em>
                            )}
                          </small>
                        </span>
                        <span className="gt-date-price">
                          <TourPrice price={tour.groupPrice} lang={lang} variant="card" showBadge={false} />{" "}
                          {t("tourCard.perPerson")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : <div className="gt-land-end" />}
          </div>
        </section>

        {/* 4. Local team */}
        <section className="gt-section gt-section--white gt-team" id="why" aria-labelledby="why-title">
          <div className="gt-container">
            <div className="gt-team-head">
              <h2 id="why-title" className="gt-h2">{t("homepage.whyTitle")}</h2>
              <p className="gt-lead">{t("homepage.whyLead")}</p>
            </div>
            <div className="gt-team-stage">
              <figure className="gt-team-photo" data-reveal="image">
                <div className="gt-team-arch">
                  <div className="gt-team-view">
                    <Image src="/profile.png" alt={t("about.altText")} fill sizes="(max-width: 575px) 110vw, (max-width: 767px) 640px, 540px" />
                  </div>
                </div>
                {/* The same photo's hands, cut out: on phones they reach out of the arch. */}
                <div className="gt-team-hands" aria-hidden="true">
                  <Image src="/profile-hands.webp" alt="" fill sizes="(max-width: 575px) 100vw, 576px" />
                </div>
              </figure>
              <ul className="gt-team-points">
                {[1, 2, 3, 4].map((n) => (
                  <li key={n}>
                    <h3>{t(`homepage.why${n}Title`)}</h3>
                    <p>{t(`homepage.why${n}Text`)}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div className="gt-team-foot">
              <a href={generalWa} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa">
                <WhatsAppIcon size={18} />
                {t("homepage.finalWa")}
              </a>
              <Link href={href("/about")} className="gt-link" prefetch={false}>
                {t("site.about")}
                <ArrowRightIcon size={16} />
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Places on our routes: a magazine spread, a photo grid on phones */}
        {routePlaces.length >= 3 && (
          <section className="gt-section gt-spread" aria-labelledby="places-title">
            <div className="gt-container">
              <div className="gt-spread-page">
                <div className="gt-spread-head" data-reveal>
                  <h2 id="places-title" className="gt-h2">{t("homepage.expTitle")}</h2>
                  <p className="gt-lead">{t("homepage.expLead")}</p>
                  <Link href={href("/places")} className="gt-link" prefetch={false}>
                    {t("homepage.expAll")}
                    <ArrowRightIcon size={16} />
                  </Link>
                </div>

                <div className={`gt-spread-places${routePlaces.length % 2 ? "" : " is-even"}`} role="list">
                  {spreadColumns.map((column, i) => (
                    <div key={column[0].id} className={`gt-spread-col gt-spread-col--${i + 1}`}>
                      {column.map((place) => (
                        <div key={place.id} className="gt-spread-place" role="listitem">
                          <Link href={href(placePath(place))} prefetch={false}>
                            <span className="gt-spread-photo">
                              <Image src={place.img} alt="" fill sizes="(max-width: 767px) 100vw, 62vw" />
                            </span>
                            <strong>{asLocalizedText(place.title, lang)}</strong>
                            <small>{formatRegionName(kaText(place.region), lang)}</small>
                          </Link>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <div className="gt-spread-foot" data-reveal>
                <p>{t("homepage.localLead")}</p>
                <a href={INSTAGRAM_LINK} target="_blank" rel="noopener noreferrer" className="gt-link">
                  <InstagramIcon size={18} />
                  <span dir="ltr">@{INSTAGRAM_HANDLE}</span>
                </a>
              </div>
            </div>
          </section>
        )}

        {/* 6. Private / custom trips: how it works + the planner as a chat */}
        <section className="gt-section gt-talk" id="plan" aria-labelledby="plan-title">
          <div className="gt-container gt-talk-grid">
            <div className="gt-talk-intro" data-reveal>
              <h2 id="plan-title" className="gt-h2">{t("homepage.planTitle")}</h2>
              <p className="gt-lead">{t("homepage.planLead")}</p>
            </div>

            <div className="gt-talk-chat" data-reveal>
              <TripPlannerForm />
            </div>

            <div className="gt-talk-how" data-reveal>
              <ol className="gt-talk-steps">
                {[1, 2, 3].map((n) => (
                  <li key={n}>
                    <strong>{t(`homepage.planStep${n}Title`)}</strong>
                    <p>{t(`homepage.planStep${n}Text`)}</p>
                  </li>
                ))}
              </ol>
              <p className="gt-talk-call">
                <PhoneIcon size={18} />
                {t("homepage.planCall")}{" "}
                <a href={`tel:${PHONE_TEL}`} dir="ltr">{PHONE_DISPLAY}</a>
              </p>
            </div>
          </div>
        </section>

        {/* 7. Transfers: one vehicle at a time with its fares */}
        <section className="gt-section gt-hall" id="transfers" aria-labelledby="transfers-title">
          <div className="gt-container">
            <TransferHall
              head={
                <div data-reveal>
                  <h2 id="transfers-title" className="gt-h2">{t("homepage.transfersTitle")}</h2>
                  <p className="gt-lead">{t("homepage.transfersLead")}</p>
                </div>
              }
              vehicles={hallVehicles}
              routes={hallRoutes}
              labels={{
                choose: t("homepage.hallChoose"),
                routes: t("homepage.routesLabel"),
                note: hallSeason
                  ? interpolate(t("homepage.hallNote"), { season: seasonLabel(hallSeason, lang) })
                  : t("homepage.hallNotePlain"),
                book: t("homepage.transfersCta"),
              }}
              bookHref={href("/transfers")}
            />

            <div className="gt-hall-foot" data-reveal>
              <ul className="gt-hall-perks">
                {[1, 2, 4].map((n) => (
                  <li key={n}>
                    <strong>{t(`transfersPage.p${n}Title`)}</strong>
                    <p>{t(`homepage.hallPerk${n}`)}</p>
                  </li>
                ))}
              </ul>
              <a href={whatsappHref(t("homepage.vipWa"))} target="_blank" rel="noopener noreferrer" className="gt-hall-vip" id="vip">
                <BriefcaseIcon size={24} />
                <span>
                  <strong>{t("homepage.vipTitle")}</strong>
                  <small>{t("homepage.vipLead")}</small>
                </span>
                <ArrowRightIcon size={18} />
              </a>
            </div>
          </div>
        </section>

        {/* 8. Reviews — only when real reviews exist */}
        <ReviewsSection reviews={reviews} t={t} tone="mist" />

        {/* 9. FAQ */}
        <section className="gt-section gt-section--white" id="faq" aria-labelledby="faq-title">
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(faqJsonLd)} />
          <div className="gt-container gt-faq">
            <div className="gt-faq-side">
              <h2 id="faq-title" className="gt-h2">{t("homepage.faqTitle")}</h2>
              <div className="gt-faq-help">
                <strong>{t("homepage.faqHelpTitle")}</strong>
                <p>{t("homepage.faqHelpText")}</p>
                <a href={generalWa} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa">
                  <WhatsAppIcon size={18} />
                  {t("site.chatWhatsapp")}
                </a>
              </div>
            </div>
            <div className="gt-faq-list">
              {faqs.map((faq, index) => (
                <details key={faq.q} className="gt-faq-item" open={index === 0}>
                  <summary>
                    <span>{faq.q}</span>
                    <PlusIcon size={20} />
                  </summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 10. Final CTA: last light on Shkhara above Ushguli, three ways to start */}
        <section className="gt-final" aria-labelledby="final-title">
          <div className="gt-final-photo">
            <Image src={headerPhoto("homeClosing")} alt="" fill sizes="(max-width: 767px) 54rem, 100vw" />
          </div>
          <div className="gt-container gt-final-body">
            <div className="gt-final-top">
              <div>
                <h2 id="final-title" className="gt-h2">{t("homepage.finalTitle")}</h2>
                <p>{t("homepage.finalText")}</p>
              </div>
              <a href={generalWa} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa gt-btn--lg">
                <WhatsAppIcon size={18} />
                {t("homepage.finalWa")}
              </a>
            </div>
            <ul className="gt-final-ways">
              {[
                tours.length > 0 && { to: href("/tours"), title: t("homepage.finalTours"), sub: t("homepage.finalToursSub") },
                { to: href("/transfers"), title: t("homepage.transfersCta"), sub: t("homepage.finalTransfersSub") },
                { to: "#plan", title: t("homepage.finalPlan"), sub: t("homepage.finalPlanSub") },
              ].filter(Boolean).map((way) => {
                const WayLink = way.to.startsWith("#") ? "a" : Link;
                return (
                <li key={way.to}>
                  <WayLink href={way.to}>
                    <span><strong>{way.title}</strong><small>{way.sub}</small></span>
                    <ArrowRightIcon size={20} />
                  </WayLink>
                </li>
              );
              })}
            </ul>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
