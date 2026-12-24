import Image from "next/image";
import Link from "next/link";
import TourPrice from "../TourPrice";
import { formatTourDate } from "../../lib/tourView";
import { interpolate } from "../../lib/i18n/translateCore";
import { getLocalizedHref } from "../../lib/siteConfig";
import { ArrowRightIcon, CalendarIcon, ClockIcon, WhatsAppIcon } from "../Icons";
import "../../styles/tour-wall.css";

// Day tours on the homepage as a wall of photos: name and both prices on the
// photo. Up to six tours; tour-wall.css lays them out by data-count so the wall
// never has an empty cell. On phones it becomes a strip that swipes sideways.
export default function TourWall({ tours = [], lang, t }) {
  const count = tours.length;
  if (!count) return null;

  return (
    <div className="gt-wall-wrap">
      <ul className="gt-wall" data-count={count} data-odd={count % 2 ? "" : undefined} data-reveal-group="">
        {tours.map((tour) => <WallTile key={tour.id} tour={tour} lang={lang} t={t} />)}
      </ul>
    </div>
  );
}

function WallTile({ tour, lang, t }) {
  const href = getLocalizedHref(`/tours/${encodeURIComponent(tour.slug || tour.id)}`, lang);
  const nextGroup = tour.groupPrice ? tour.departures.find((d) => d.freeSeats !== 0) : null;
  const region = tour.regions.length > 1 ? `${tour.region} +${tour.regions.length - 1}` : tour.region;
  const prices = [
    tour.groupPrice && [t("tourCard.groupShort"), tour.groupPrice],
    tour.privatePrice && [t("tourCard.privateShort"), tour.privatePrice],
  ].filter(Boolean);

  return (
    <li className="gt-wall-tile">
      {tour.img && <Image src={tour.img} alt="" fill sizes="(max-width: 700px) 80vw, (max-width: 1000px) 50vw, 740px" />}
      {tour.duration && <p className="gt-wall-tag"><ClockIcon size={18} />{tour.duration}</p>}
      <div className="gt-wall-body">
        {(region || nextGroup) && (
          <p className="gt-wall-meta">
            {region && <span title={tour.regions.length > 1 ? tour.regions.join(", ") : undefined}>{region}</span>}
            {nextGroup && (
              <span>
                <CalendarIcon size={15} />
                {interpolate(t("tourCard.nextGroup"), { date: formatTourDate(nextGroup.date, lang, { day: "numeric", month: "short" }) })}
              </span>
            )}
          </p>
        )}
        <h3 className="gt-wall-title">
          <Link href={href} className="gt-stretched" prefetch={false}>{tour.title}</Link>
        </h3>
        <div className="gt-wall-foot">
          {prices.map(([label, price]) => (
            <p key={label}>
              <TourPrice price={price} lang={lang} variant="card" showBadge={false} approx />
              <span className="gt-wall-label">{label}</span>
            </p>
          ))}
          <span className="gt-wall-go"><ArrowRightIcon size={20} /></span>
        </div>
      </div>
    </li>
  );
}

// "Can't find your route?" as a quiet band under the wall. Takes the same props
// as HelpCard in TourGrid.jsx.
export function PlanBand({ id, title, text, ctaLabel, planHref, waHref }) {
  return (
    <aside className="gt-plan-band" aria-labelledby={id}>
      <div>
        <h3 id={id} className="gt-plan-band-title">{title}</h3>
        <p>{text}</p>
      </div>
      <div className="gt-plan-band-actions">
        <a href={waHref} target="_blank" rel="noopener noreferrer" className="gt-link"><WhatsAppIcon size={18} />WhatsApp</a>
        <a href={planHref} className="gt-btn gt-btn--gold">{ctaLabel}</a>
      </div>
    </aside>
  );
}
