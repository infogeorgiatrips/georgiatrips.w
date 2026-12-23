import { Fragment } from "react";
import { jsonLdHtml } from "../lib/jsonLd";
import Image from "next/image";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import TourPrice from "../components/TourPrice";
import TourGrid from "../components/site/TourGrid";
import HotOffers from "../components/site/HotOffers";
import RouteLinks from "../components/transfers/RouteLinks";
import Blade from "../components/site/Blade";
import ReviewsSection, { visibleReviews } from "../components/site/ReviewsSection";
import TripPlannerForm from "../components/homepage/TripPlannerForm";
import HeroSearch from "../components/homepage/HeroSearch";
import GeorgiaMap from "../components/homepage/GeorgiaMap";
import HeroSlides from "../components/homepage/HeroSlides";
import HashScroll from "../components/homepage/HashScroll";
import { getCachedPlaces, getCachedReviews, getCachedTours } from "../lib/server/cachedData";
import { compareRecommended, formatTourDate, isLowSeats, toTourViews } from "../lib/tourView";
import { tourPath, placePath } from "../lib/slugs";
import { getTranslator, interpolate } from "../lib/i18n/translate";
import { getLocalizedHref, getRequestLocale, SITE_URL } from "../lib/siteConfig";
import { asLocalizedText } from "../lib/toursFirestore";
import { getTourRegions } from "../lib/toursShared";
import { formatRegionName } from "../lib/placesMeta";
import { getRoutePage } from "../lib/transfers/routePages";
import { INSTAGRAM_HANDLE, INSTAGRAM_LINK, PHONE_DISPLAY, PHONE_TEL, whatsappHref } from "../lib/shared";
import {
  ArrowRightIcon, BriefcaseIcon, CheckIcon, InstagramIcon, LuggageIcon, PhoneIcon, PlusIcon, UsersIcon, WhatsAppIcon,
} from "../components/Icons";
import "../styles/home.css";
import "../styles/tour-card.css";

// Server-rendered homepage. Everything shown comes from Firestore (tours,
// departures, places, reviews) or from the dictionaries; nothing is invented.
// Funnel order: hero with search -> next departures -> bookable tours ->
// regions map -> local team -> places on our routes -> private trip planner
// -> transfers and fleet -> reviews (only if real) -> FAQ -> final CTA.

// Hero photos, in order. Batumi first: it is where the company is based.
const HERO_SLIDES = [
  { key: "Adjara", src: "/adjara.jpg", position: "62% 50%" },
  { key: "Svaneti", src: "/svaneti.jpg", position: "60% 45%" },
  { key: "Tbilisi", src: "/tbilisi.jpg", position: "50% 45%" },
];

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
  { key: "sedan", img: "/1car.webp", pax: 3, bags: 2 },
  { key: "minivan", img: "/2car.webp", pax: 6, bags: 5 },
  { key: "jeep", img: "/3car.webp", pax: 4, bags: 3 },
  { key: "sprinter", img: "/4car.webp", pax: 19, bags: 14 },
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

  const nextDepartures = tours
    .flatMap((tour) => (tour.groupPrice ? openDepartures(tour).slice(0, 1).map((departure) => ({ tour, departure })) : []))
    .sort((a, b) => a.departure.date.localeCompare(b.departure.date))
    .slice(0, 3);
  // No group dates coming up: the board lists the most popular tours instead,
  // so it always has something bookable with a price.
  const heroPicks = nextDepartures.length ? [] : tours.filter((tour) => tour.groupPrice || tour.privatePrice).slice(0, 3);
  const board = nextDepartures.length ? nextDepartures : heroPicks.map((tour) => ({ tour, departure: null }));
  const boardKey = nextDepartures.length ? "departures" : "popular";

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
        {/* 1. Hero: the logo's blade as a blue panel, the photo untouched beside it */}
        <section className="gt-hero" aria-labelledby="hero-title">
          <div className="gt-hero-stage">
            <HeroSlides
              slides={HERO_SLIDES.map((slide) => {
                const name = t(`homepage.heroSlide${slide.key}`);
                return { src: slide.src, position: slide.position, name, alt: interpolate(t("homepage.heroSlideAlt"), { place: name }) };
              })}
              goLabel={t("homepage.heroSlideGo")}
            />
            {/* Drawn twice: a side edge for wide screens, a lower edge for phones. */}
            <Blade edge="side" />
            <Blade edge="under" />
          </div>

          <div className="gt-container gt-hero-inner">
            <div className="gt-hero-copy">
              <h1 id="hero-title" className="gt-display gt-hero-title">{heroTitle(t("homepage.heroTitle"))}</h1>
              <p className="gt-hero-lead">{t("homepage.heroLead")}</p>
              <ul className="gt-hero-assurances">
                {[4, 3, 6].map((n) => (
                  <li key={n}><CheckIcon size={18} />{t(`trust.t${n}Title`)}</li>
                ))}
              </ul>
            </div>
            <HeroSearch regionCounts={regionCounts} departures={searchDepartures} />
          </div>
        </section>

        {/* Departures board: real dates and prices, straight after the first screen */}
        {board.length > 0 && (
          <section className="gt-board" aria-labelledby="board-title">
            <div className="gt-container gt-board-inner">
              <div className="gt-board-head">
                <h2 id="board-title" className="gt-h3">{t(`homepage.${boardKey}Title`)}</h2>
                <p>{t(`homepage.${boardKey}Note`)}</p>
                <Link href={href(boardKey === "departures" ? "/tours?format=group" : "/tours")} className="gt-link" prefetch={false}>
                  {t("homepage.departuresAll")}
                  <ArrowRightIcon size={16} />
                </Link>
              </div>
              <ul className="gt-board-list" data-count={board.length}>
                {board.map(({ tour, departure }) => (
                  <li key={tour.id}>
                    <Link href={href(tourPath(tour))} className="gt-board-item">
                      {departure && (
                        <time className="gt-board-date" dateTime={departure.date}>
                          <b>{formatTourDate(departure.date, lang, { day: "numeric" })}</b>
                          <span>{formatTourDate(departure.date, lang, { month: "long" })}</span>
                        </time>
                      )}
                      <span className="gt-board-title">{tour.title}</span>
                      <span className="gt-board-meta">
                        {[tour.duration, tour.regions.length > 1 ? `${tour.region} +${tour.regions.length - 1}` : tour.region].filter(Boolean).join(" · ")}
                      </span>
                      <span className="gt-board-foot">
                        <span className="gt-board-price">
                          <TourPrice price={departure ? tour.groupPrice : tour.groupPrice || tour.privatePrice} lang={lang} variant="card" showBadge={false} />
                          <small>{t(tour.groupPrice ? "tourCard.perPerson" : "tourCard.privateLabel")}</small>
                        </span>
                        {departure && isLowSeats(departure.freeSeats, tour.groupMax) && (
                          <span className="gt-board-seats">{interpolate(t("tourDetail.groupSeatsHint"), { seats: departure.freeSeats, max: tour.groupMax })}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {hotTours.length > 0 && (
          <section className="gt-section gt-section--mist gt-hot-section" id="hot-offers" aria-labelledby="hot-title">
            <div className="gt-container">
              <div className="gt-section-head gt-section-head--duo" data-reveal>
                <div>
                  <h2 id="hot-title" className="gt-h2">{t(hotTours.length === 1 ? "homepage.hotTitleOne" : "homepage.hotTitle")}</h2>
                </div>
                <div className="gt-section-head-aside">
                  <p className="gt-lead">{t("homepage.hotLead")}</p>
                </div>
              </div>
              <HotOffers tours={hotTours} lang={lang} t={t} />
            </div>
          </section>
        )}

        {/* 2. Bookable tours: day trips, then multi-day tours in their own
            section. Shown whenever there are day trips, or when there are no
            tours at all (the empty state invites a private trip instead). */}
        {(dayTours.length > 0 || (multiDayTours.length === 0 && hotTours.length === 0)) && (
        <section className="gt-section gt-section--paper" id="tours" aria-labelledby="tours-title">
          <div className="gt-container">
            <div className="gt-section-head gt-section-head--duo" data-reveal>
              <div>
                <h2 id="tours-title" className="gt-h2">{t(dayTours.length ? "homepage.toursTitle" : "homepage.toursEmptyTitle")}</h2>
              </div>
              <div className="gt-section-head-aside">
                <p className="gt-lead">{t(dayTours.length ? "homepage.toursLead" : "homepage.toursEmptyLead")}</p>
                {dayTours.length > 0 && (
                  <Link href={href("/tours")} className="gt-link">
                    {t("homepage.toursAll")}
                    <ArrowRightIcon size={16} />
                  </Link>
                )}
              </div>
            </div>

            {/* The plan-a-trip card fills whatever the last row leaves (0–6 tours);
                it goes under the multi-day section instead when that one exists.
                The hero photo is the LCP image; these cards sit below the fold and load lazily. */}
            <TourGrid
              items={dayTours.slice(0, 6).map((tour) => ({ tour }))}
              lang={lang}
              t={t}
              reveal
              lead
              swipe
              help={multiDayTours.length ? null : helpCard(dayTours.length)}
            />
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

        {/* 3. Regions map */}
        <section className="gt-section gt-section--mist" id="destinations" aria-labelledby="regions-title">
          <div className="gt-container">
            <div className="gt-section-head gt-section-head--duo" data-reveal>
              <div>
                <h2 id="regions-title" className="gt-h2">{t("homepage.destTitle")}</h2>
              </div>
              <div className="gt-section-head-aside">
                <p className="gt-lead">{t("homepage.destLead")}</p>
              </div>
            </div>
            <GeorgiaMap regions={mapRegions} />
          </div>
        </section>

        {/* 4. Local team */}
        <section className="gt-section gt-section--white gt-why-section" id="why" aria-labelledby="why-title">
          <div className="gt-container gt-why">
            <div className="gt-why-media" data-reveal="image">
              <Image src="/profile.png" alt={t("about.altText")} fill sizes="(max-width: 900px) 100vw, 46vw" />
            </div>
            <div className="gt-why-copy">
              <h2 id="why-title" className="gt-h2">{t("homepage.whyTitle")}</h2>
              <p className="gt-lead">{t("homepage.whyLead")}</p>
              <ul className="gt-why-points">
                {[1, 2, 3, 4].map((n) => (
                  <li key={n} className="gt-why-point">
                    <h3>{t(`homepage.why${n}Title`)}</h3>
                    <p>{t(`homepage.why${n}Text`)}</p>
                  </li>
                ))}
              </ul>
              <Link href={href("/about")} className="gt-link" prefetch={false}>
                {t("site.about")}
                <ArrowRightIcon size={16} />
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Places on our routes */}
        {routePlaces.length >= 3 && (
          <section className="gt-section gt-section--navy gt-places-section" aria-labelledby="places-title">
            <div className="gt-container">
              <div className="gt-section-head gt-section-head--duo" data-reveal>
                <div>
                  <h2 id="places-title" className="gt-h2">{t("homepage.expTitle")}</h2>
                </div>
                <div className="gt-section-head-aside">
                  <p className="gt-lead">{t("homepage.expLead")}</p>
                  <Link href={href("/places")} className="gt-link" prefetch={false}>
                    {t("homepage.expAll")}
                    <ArrowRightIcon size={16} />
                  </Link>
                </div>
              </div>

              <ul className={`gt-places gt-places--${routePlaces.length}`} data-reveal-group>
                {routePlaces.map((place) => (
                  <li key={place.id} className="gt-place">
                    <Link href={href(placePath(place))} prefetch={false}>
                      <Image src={place.img} alt={asLocalizedText(place.title, lang)} fill sizes="(max-width: 900px) 70vw, 40vw" />
                      <span className="gt-place-caption">
                        <small>{formatRegionName(kaText(place.region), lang)}</small>
                        {asLocalizedText(place.title, lang)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="gt-places-foot" data-reveal>
                <p>{t("homepage.localLead")}</p>
                <a href={INSTAGRAM_LINK} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--ghost-light">
                  <InstagramIcon size={18} />
                  <span>@{INSTAGRAM_HANDLE}</span>
                </a>
              </div>
            </div>
          </section>
        )}

        {/* 6. Private / custom trips: how it works + three-step planner */}
        <section className="gt-section gt-section--mist gt-plan-section" id="plan" aria-labelledby="plan-title">
          <div className="gt-container gt-plan">
            <div className="gt-plan-copy" data-reveal="left">
              <h2 id="plan-title" className="gt-h2">{t("homepage.planTitle")}</h2>
              <p className="gt-lead">{t("homepage.planLead")}</p>

              <ol className="gt-plan-steps">
                {[1, 2, 3].map((n) => (
                  <li key={n}>
                    <span className="gt-plan-step-num" aria-hidden="true">{n}</span>
                    <div>
                      <strong>{t(`homepage.planStep${n}Title`)}</strong>
                      <p>{t(`homepage.planStep${n}Text`)}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <ul className="gt-plan-tags">
                {[1, 2, 3, 4, 5].map((n) => (
                  <li key={n}>
                    <CheckIcon size={14} />
                    {t(`homepage.planInc${n}`)}
                  </li>
                ))}
              </ul>

              <p className="gt-plan-call">
                <PhoneIcon size={17} />
                {t("homepage.planCall")}{" "}
                <a href={`tel:${PHONE_TEL}`} dir="ltr">{PHONE_DISPLAY}</a>
              </p>
            </div>
            <div className="gt-plan-form" data-reveal="right">
              <TripPlannerForm />
            </div>
          </div>
        </section>

        {/* 7. Transfers & fleet */}
        <section className="gt-section gt-section--white" id="transfers" aria-labelledby="transfers-title">
          <div className="gt-container">
            <div className="gt-section-head gt-section-head--duo" data-reveal>
              <h2 id="transfers-title" className="gt-h2">{t("homepage.transfersTitle")}</h2>
              <div className="gt-section-head-aside">
                <p className="gt-lead">{t("homepage.transfersLead")}</p>
                <Link href={href("/transfers")} className="gt-btn gt-btn--navy">
                  {t("homepage.transfersCta")}
                  <ArrowRightIcon size={17} />
                </Link>
              </div>
            </div>

            <ul className="gt-fleet" data-reveal>
              {FLEET.map((vehicle) => (
                <li key={vehicle.key}>
                  <Link href={href("/transfers")} className="gt-fleet-item" prefetch={false}>
                    <span className="gt-fleet-media">
                      <Image src={vehicle.img} alt="" fill sizes="(max-width: 980px) 50vw, 25vw" />
                    </span>
                    <span className="gt-fleet-info">
                      <strong>{t(`transfersPage.vehicles.${vehicle.key}.name`)}</strong>
                      <small><UsersIcon size={15} />{interpolate(t("transfersPage.capacityPax"), { count: vehicle.pax })}</small>
                      <small><LuggageIcon size={15} />{interpolate(t("transfersPage.capacityBags"), { count: vehicle.bags })}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="gt-transfer">
              <div>
                <h3 className="gt-h3 gt-transfer-title">{t("homepage.routesLabel")}</h3>
                <RouteLinks routes={HOME_ROUTES.map(getRoutePage).filter(Boolean)} lang={lang} />
              </div>
              <div className="gt-transfer-side">
                <ul className="gt-transfer-perks">
                  {[1, 2, 4].map((n) => (
                    <li key={n}>
                      <strong>{t(`transfersPage.p${n}Title`)}</strong>
                      <p>{t(`transfersPage.p${n}Desc`)}</p>
                    </li>
                  ))}
                </ul>
                <a href={whatsappHref(t("homepage.vipWa"))} target="_blank" rel="noopener noreferrer" className="gt-vip-link" id="vip">
                  <BriefcaseIcon size={22} />
                  <span>
                    <strong>{t("homepage.vipTitle")}</strong>
                    <small>{t("homepage.vipLead")}</small>
                  </span>
                  <ArrowRightIcon size={18} />
                </a>
              </div>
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

        {/* 10. Final CTA */}
        <section className="gt-final" aria-labelledby="final-title">
          <div className="gt-final-stage">
            <Image src="/mestia.webp" alt="" fill sizes="100vw" />
            <Blade edge="under" />
          </div>
          <div className="gt-container gt-final-copy">
            <h2 id="final-title" className="gt-h2">{t("homepage.finalTitle")}</h2>
            <p>{t("homepage.finalText")}</p>
            <div className="gt-final-actions">
              {tours.length > 0 && (
                <Link href={href("/tours")} className="gt-btn gt-btn--gold gt-btn--lg">
                  {t("homepage.finalTours")}
                  <ArrowRightIcon size={18} />
                </Link>
              )}
              <a href={generalWa} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa gt-btn--lg">
                <WhatsAppIcon size={18} />
                {t("homepage.finalWa")}
              </a>
              <a href="#plan" className="gt-btn gt-btn--ghost-light gt-btn--lg">{t("homepage.finalPlan")}</a>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
