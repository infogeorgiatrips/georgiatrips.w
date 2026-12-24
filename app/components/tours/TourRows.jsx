import Image from "next/image";
import Link from "next/link";
import TourPrice from "../TourPrice";
import { formatTourDate } from "../../lib/tourView";
import { interpolate } from "../../lib/i18n/translateCore";
import { getLocalizedHref } from "../../lib/siteConfig";
import { CalendarIcon, CheckIcon, ClockIcon, LocationIcon, UsersIcon } from "../Icons";

// The catalog list: photo and text side by side. The first tour of the first
// page is a wide card (`lead`), the rest run in two columns; an odd last
// one is wide too, so no row is left half empty.
export default function TourRows({ items, lang, t, lead = false }) {
  const rest = items.length - (lead ? 1 : 0);
  return (
    <div className="gt-trows-wrap">
      <div className="gt-trows" data-odd={rest % 2 ? "" : undefined}>
        {items.map(({ tour, eager, dateMatch }, index) => (
          <TourRow key={tour.id} tour={tour} lang={lang} t={t} eager={eager} dateMatch={dateMatch} lead={lead && index === 0} />
        ))}
      </div>
    </div>
  );
}

function TourRow({ tour, lang, t, eager, dateMatch, lead }) {
  // The group price leads only while a departure with free seats is scheduled
  // (same rule as TourCard).
  const nextGroup = tour.departures.find((d) => d.freeSeats !== 0);
  const leadGroup = Boolean(tour.groupPrice && (nextGroup || !tour.privatePrice));
  const price = leadGroup ? tour.groupPrice : tour.privatePrice;
  const altPrice = leadGroup ? tour.privatePrice : tour.groupPrice;
  const peopleMax = leadGroup ? tour.groupMax : tour.privateMax || tour.groupMax;
  const shortDate = (iso) => formatTourDate(iso, lang, { day: "numeric", month: "short" }).replace(/ /g, "\u00a0");

  const hot = tour.isHotOffer
    ? `${t("tourCard.hotOffer")}${tour.hotOfferUntil ? ` · ${interpolate(t("tourCard.hotUntil"), { date: shortDate(tour.hotOfferUntil) })}` : ""}`
    : "";
  const badge = hot || tour.badge;

  const isGroupDay = dateMatch ? dateMatch === "group" : leadGroup && Boolean(nextGroup);
  let day = "";
  if (dateMatch) day = t(dateMatch === "group" ? "toursPage.groupOnDate" : "toursPage.privateOnDate");
  else if (isGroupDay) day = interpolate(t("tourCard.nextGroup"), { date: shortDate(nextGroup.date) });
  else if (tour.hasPrivate) day = t("tourCard.anyDay");

  return (
    <article className={`gt-trow${lead ? " gt-trow--lead" : ""}`}>
      <div className="gt-trow-photo">
        {tour.img && (
          <Image
            src={tour.img}
            alt={tour.title}
            fill
            sizes={lead ? "(max-width: 700px) 100vw, 620px" : "(max-width: 700px) 360px, 430px"}
            loading={eager ? "eager" : "lazy"}
          />
        )}
        {badge && <span className={`gt-trow-badge${hot ? " is-hot" : ""}`}>{badge}</span>}
      </div>

      <div className="gt-trow-body">
        {hot && !lead && <span className="gt-trow-badge gt-trow-badge--inline is-hot">{hot}</span>}
        <h3 className="gt-trow-title">
          <Link href={getLocalizedHref(`/tours/${encodeURIComponent(tour.slug || tour.id)}`, lang)} prefetch={false}>{tour.title}</Link>
        </h3>
        <ul className="gt-trow-facts">
          {tour.region && <li><LocationIcon size={16} />{tour.regions.join(", ")}</li>}
          {tour.duration && <li><ClockIcon size={16} />{tour.duration}</li>}
          {peopleMax && <li><UsersIcon size={16} />{interpolate(t("tourCard.upTo"), { count: peopleMax })}</li>}
        </ul>
        {day && <p className={`gt-trow-day${isGroupDay ? " is-group" : ""}`}><CalendarIcon size={16} />{day}</p>}
        {lead && (
          <ul className="gt-trow-perks">
            <li><CheckIcon size={17} />{t("trust.t3Title")}</li>
            <li><CheckIcon size={17} />{t("trust.t4Title")}</li>
          </ul>
        )}
        <div className="gt-trow-foot">
          <div className="gt-trow-price">
            {price && (
              <>
                <strong><TourPrice price={price} lang={lang} variant="card" approx /></strong>
                <span>{t(leadGroup ? "tourCard.perPerson" : "tourCard.privateLabel")}</span>
              </>
            )}
          </div>
          {/* The title link covers the whole card; this only shows where it leads. */}
          <span className="gt-trow-go" aria-hidden="true">{t("toursPage.view")}</span>
        </div>
        {altPrice && (
          <p className="gt-trow-alt">
            {t(leadGroup ? "tourCard.privateLabel" : "tourCard.groupLabel")}:{" "}
            <b><TourPrice price={altPrice} lang={lang} variant="card" showBadge={false} /></b>
            {leadGroup ? "" : ` ${t("tourCard.perPerson")} · ${t("tourCard.groupScheduledOnly")}`}
          </p>
        )}
      </div>
    </article>
  );
}
