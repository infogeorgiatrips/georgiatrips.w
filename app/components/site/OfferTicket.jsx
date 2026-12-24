import Image from "next/image";
import Link from "next/link";
import TourPrice from "../TourPrice";
import { formatTourDate } from "../../lib/tourView";
import { interpolate } from "../../lib/i18n/translateCore";
import { getLocalizedHref } from "../../lib/siteConfig";
import { CalendarIcon, CarIcon, CheckIcon, ClockIcon } from "../Icons";

const SHORT_DATE = { day: "numeric", month: "short" };

// Start of the route and where it leads. A round trip ends where it began, so
// its destination is the last stop before the way back.
function routeEnds(stops) {
  const from = stops[0];
  const to = stops.findLast((stop) => stop !== from);
  return from && to ? { from, to } : null;
}

// One hot offer as a travel ticket, like the search bar in the hero: photo and
// journey on the white part, price and booking on the amber stub. Takes a view
// model from toTourView(). The layout follows the ticket's own width
// (container query in offer-ticket.css).
export default function OfferTicket({ tour, lang, t, sizes }) {
  const href = getLocalizedHref(`/tours/${encodeURIComponent(tour.slug || tour.id)}`, lang);
  // As on the tour card: the group price leads only while a group departure
  // with free seats is scheduled.
  const nextGroup = tour.groupPrice ? tour.departures.find((d) => d.freeSeats !== 0) : null;
  const leadGroup = Boolean(nextGroup || (tour.groupPrice && !tour.privatePrice));
  const price = leadGroup ? tour.groupPrice : tour.privatePrice;
  const otherPrice = leadGroup ? tour.privatePrice : tour.groupPrice;
  const peopleMax = leadGroup ? tour.groupMax : tour.privateMax;
  const route = routeEnds(tour.stops);

  const facts = [
    tour.duration && [t("tourCard.durationLabel"), tour.duration],
    peopleMax && [t("tourCard.groupSizeLabel"), interpolate(t("tourCard.privateUpTo"), { count: peopleMax })],
    tour.stops.length > 1 && [t("tourCard.routeLabel"), interpolate(t("tourCard.stops"), { count: tour.stops.length })],
  ].filter(Boolean);

  return (
    <article className="gt-offer">
      <div className="gt-offer-main">
        <div className="gt-offer-photo">
          {tour.img && <Image src={tour.img} alt={tour.title} fill sizes={sizes} />}
          {(tour.hotOfferUntil || tour.badge) && (
            <span className="gt-offer-chips">
              {tour.hotOfferUntil && (
                <span className="gt-chip gt-chip--light">
                  <ClockIcon size={14} />
                  {interpolate(t("tourCard.hotUntil"), { date: formatTourDate(tour.hotOfferUntil, lang, SHORT_DATE) })}
                </span>
              )}
              {tour.badge && <span className="gt-chip gt-chip--light">{tour.badge}</span>}
            </span>
          )}
        </div>

        <div className="gt-offer-body">
          <h3 className="gt-offer-title">
            <Link href={href} className="gt-stretched" prefetch={false}>{tour.title}</Link>
          </h3>
          <div className="gt-offer-details">
            {route && (
              <div className="gt-offer-route">
                <p><strong>{route.from}</strong>{tour.startTime && <span>{tour.startTime}</span>}</p>
                <span className="gt-offer-road"><CarIcon size={30} strokeWidth={1.6} className="gt-flip-rtl" /></span>
                <p><strong>{route.to}</strong>{tour.region && <span>{tour.region}</span>}</p>
              </div>
            )}
            {facts.length > 0 && (
              <dl className="gt-offer-facts">
                {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            )}
          </div>
        </div>
      </div>

      <div className="gt-offer-stub">
        {price && (
          <div>
            <p className="gt-offer-price"><TourPrice price={price} lang={lang} variant="card" approx /></p>
            <p className="gt-offer-price-note">{t(leadGroup ? "tourCard.perPersonGroup" : "tourCard.privateLabel")}</p>
            {otherPrice && (
              <p className="gt-offer-price-alt">
                {t(leadGroup ? "tourCard.privateLabel" : "tourCard.groupLabel")}:{" "}
                <TourPrice price={otherPrice} lang={lang} variant="card" showBadge={false} />
              </p>
            )}
          </div>
        )}
        <ul className="gt-offer-terms">
          {nextGroup && (
            <li><CalendarIcon size={19} />{interpolate(t("tourCard.nextGroup"), { date: formatTourDate(nextGroup.date, lang, SHORT_DATE) })}</li>
          )}
          {!nextGroup && tour.hasPrivate && <li><CalendarIcon size={19} />{t("tourCard.anyDay")}</li>}
          <li><CheckIcon size={19} />{t("trust.t4Title")}</li>
          {!tour.isMultiDay && <li><CheckIcon size={19} />{t("trust.t3Title")}</li>}
        </ul>
        <Link
          href={href}
          className="gt-btn gt-offer-cta"
          prefetch={false}
          aria-label={interpolate(t("tourCard.bookAria"), { title: tour.title })}
        >
          {t("tourCard.book")}
        </Link>
      </div>
    </article>
  );
}
