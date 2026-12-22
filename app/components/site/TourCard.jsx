import Image from "next/image";
import Link from "next/link";
import TourPrice from "../TourPrice";
import { excerpt, formatTourDate } from "../../lib/tourView";
import { interpolate } from "../../lib/i18n/translateCore";
import { getLocalizedHref } from "../../lib/siteConfig";
import { ArrowRightIcon, CalendarIcon, ClockIcon, LocationIcon, RouteIcon, UsersIcon } from "../Icons";
import "../../styles/tour-card.css";

// Renders on the server (homepage, landing pages) or inside client components
// (catalog). Takes a view model from toTourView() and a translate function.
// `dateMatch` ("group" | "private") is set by the catalog when a date filter is
// active, so the card explains why it matches that day.
// `showDesc` adds a short description that only shows when the card is laid
// out wide (the hot-offers spotlight, see HotOffers.jsx).
export default function TourCard({ tour, lang, t, headingLevel = 3, eager = false, sizes, dateMatch = null, showDesc = false }) {
  const Heading = `h${headingLevel}`;
  const tourHref = getLocalizedHref(`/tours/${encodeURIComponent(tour.slug || tour.id)}`, lang);
  // The group price leads only while a group departure with free seats is
  // scheduled. Otherwise the card led with a per-person price the tour page
  // then showed as "not scheduled", and the bookable price was the private one.
  const groupBookable = Boolean(tour.groupPrice && tour.departures?.some((d) => d.freeSeats !== 0));
  const leadGroup = groupBookable || (tour.groupPrice && !tour.privatePrice);
  const peopleMax = leadGroup ? tour.groupMax : tour.privateMax || tour.groupMax;
  const hotUntil = tour.isHotOffer && tour.hotOfferUntil
    ? interpolate(t("tourCard.hotUntil"), { date: formatTourDate(tour.hotOfferUntil, lang, { day: "numeric", month: "short" }) })
    : "";
  const desc = showDesc ? excerpt(tour.desc, 220) : "";
  const nextDate = tour.nextDeparture
    ? formatTourDate(tour.nextDeparture.date, lang, { day: "numeric", month: "short" })
    : "";

  return (
    <article className={`gt-card gt-card--interactive gt-tour-card${tour.isHotOffer ? " is-hot" : ""}`}>
      <div className="gt-card-media gt-tour-card-media">
        {tour.img && (
          <Image
            src={tour.img}
            alt={tour.title}
            fill
            sizes={sizes || "(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw"}
            loading={eager ? "eager" : "lazy"}
          />
        )}
        {(tour.isHotOffer || tour.badge) && (
          <span className="gt-tour-card-badges">
            {tour.isHotOffer && <span className="gt-chip gt-tour-card-hot">{t("tourCard.hotOffer")}{hotUntil ? ` · ${hotUntil}` : ""}</span>}
            {tour.badge && <span className="gt-chip gt-chip--light">{tour.badge}</span>}
          </span>
        )}
        {tour.region && (
          // Several regions: the first by name, the rest as a "+N" pill (all
          // of them in the tooltip) so a long list never covers the photo.
          <span className="gt-tour-card-region" title={tour.regions?.length > 1 ? tour.regions.join(", ") : undefined}>
            <LocationIcon size={14} />
            <span className="gt-tour-card-region-name">{tour.region}</span>
            {tour.regions?.length > 1 && (
              <span className="gt-tour-card-region-more" aria-label={tour.regions.slice(1).join(", ")}>
                +{tour.regions.length - 1}
              </span>
            )}
          </span>
        )}
      </div>

      <div className="gt-tour-card-body">
        <Heading className="gt-h3 gt-tour-card-title">
          <Link href={tourHref} className="gt-stretched" prefetch={false}>{tour.title}</Link>
        </Heading>

        <ul className="gt-tour-facts">
          {tour.duration && <li><ClockIcon size={15} />{tour.duration}</li>}
          {peopleMax && <li><UsersIcon size={15} />{interpolate(t("tourCard.upTo"), { count: peopleMax })}</li>}
          {tour.stops.length > 1 && <li><RouteIcon size={15} />{interpolate(t("tourCard.stops"), { count: tour.stops.length })}</li>}
        </ul>

        {desc && <p className="gt-tour-card-desc gt-tour-card-desc--wide">{desc}</p>}

        {dateMatch ? (
          <div className="gt-tour-card-dates">
            <span className={`gt-chip ${dateMatch === "group" ? "gt-chip--gold" : "gt-chip--teal"}`}>
              <CalendarIcon size={13} />
              {t(dateMatch === "group" ? "toursPage.groupOnDate" : "toursPage.privateOnDate")}
            </span>
          </div>
        ) : (nextDate || tour.hasPrivate) && (
          <div className="gt-tour-card-dates">
            {nextDate && (
              <span className="gt-chip gt-chip--gold">
                <CalendarIcon size={13} />
                {interpolate(t("tourCard.nextGroup"), { date: nextDate })}
              </span>
            )}
            {tour.hasPrivate && <span className="gt-chip">{t("tourCard.privateAnyDay")}</span>}
          </div>
        )}

        <div className="gt-tour-card-foot">
          <div className="gt-tour-price">
            {leadGroup ? (
              <>
                <span className="gt-tour-price-main">
                  <strong><TourPrice price={tour.groupPrice} lang={lang} variant="card" approx /></strong>
                  <small>{t("tourCard.perPersonGroup")}</small>
                </span>
                {tour.privatePrice && (
                  <span className="gt-tour-price-alt">
                    {t("tourCard.privateLabel")}:{" "}
                    <strong><TourPrice price={tour.privatePrice} lang={lang} variant="card" showBadge={false} /></strong>
                    {tour.privateMax ? ` · ${interpolate(t("tourCard.privateUpTo"), { count: tour.privateMax })}` : ""}
                  </span>
                )}
              </>
            ) : tour.privatePrice ? (
              <>
                <span className="gt-tour-price-main">
                  <strong><TourPrice price={tour.privatePrice} lang={lang} variant="card" approx /></strong>
                  <small>
                    {t("tourCard.privateLabel")}
                    {tour.privateMax ? ` · ${interpolate(t("tourCard.privateUpTo"), { count: tour.privateMax })}` : ""}
                  </small>
                </span>
                {tour.groupPrice && (
                  <span className="gt-tour-price-alt">
                    {t("tourCard.groupLabel")}:{" "}
                    <strong><TourPrice price={tour.groupPrice} lang={lang} variant="card" showBadge={false} /></strong>
                    {` ${t("tourCard.perPerson")} · ${t("tourCard.groupScheduledOnly")}`}
                  </span>
                )}
              </>
            ) : null}
          </div>

          <Link
            href={tourHref}
            className="gt-btn gt-btn--soft gt-btn--sm gt-tour-card-cta"
            prefetch={false}
            aria-label={interpolate(t("tourCard.bookAria"), { title: tour.title })}
          >
            <span>{t("tourCard.book")}</span>
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}
