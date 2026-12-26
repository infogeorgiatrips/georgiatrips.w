"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import TourPrice from "../TourPrice";
import { REGION_CENTERS, REGION_PATHS, projectLatLng } from "../../lib/georgiaMap";
import { MAP_LOCATIONS } from "../../lib/mapLocations";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { interpolate } from "../../lib/i18n/translateCore";
import { getLocalizedHref } from "../../lib/siteConfig";
import { asLocalizedText } from "../../lib/toursShared";
import { ArrowRightIcon, LocationIcon, WhatsAppIcon } from "../Icons";

// Room is left on the west side for the panel, which stands in the Black Sea.
const VIEW = { x: -34, y: -8, w: 834, h: 417 };
const LAND = Object.values(REGION_PATHS).join("");

// Names sit on the region's centre, moved where a border or a neighbour is close.
const LABEL_SHIFT = {
  "GE-AJ": [2, 2], "GE-GU": [2, -4], "GE-KK": [-6, 8], "GE-MM": [0, 0],
  "GE-SK": [-7, 2], "GE-SZ": [36, -36], "GE-TB": [3, -13],
};

const labelStyle = (code) => {
  const [x, y] = REGION_CENTERS[code];
  const [dx, dy] = LABEL_SHIFT[code] || [0, 0];
  return {
    "--gt-x": `${(((x + dx - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`,
    "--gt-y": `${(((y + dy - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`,
  };
};

const noChanges = () => () => {};

// Georgia as a raised model. The chosen region lifts out in gold and the panel
// shows one of its tours, or how to ask for a private trip there. The region
// names are the controls: on the map on wide screens, a swipeable row under it
// on phones. The shapes themselves only add a bigger target for the mouse.
export default function GeorgiaMap({ regions = [] }) {
  const { t, lang } = useLanguage();
  const byCode = useMemo(() => Object.fromEntries(regions.map((r) => [r.code, r])), [regions]);
  const [active, setActive] = useState(regions[0]?.code);
  const shown = byCode[active];
  const names = useRef(null);
  // The outlines are 43 KB of decoration, written into the page they would be a
  // sixth of it. The browser draws them; the names and links are in the HTML.
  const inBrowser = useSyncExternalStore(noChanges, () => true, () => false);

  // On phones the names are a swipeable row: bring the chosen one into view.
  const choose = (code) => {
    setActive(code);
    const row = names.current;
    const button = row?.querySelector(`[data-code="${code}"]`);
    if (!button || row.scrollWidth <= row.clientWidth) return;
    const a = button.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), behavior: calm ? "auto" : "smooth" });
  };

  const locations = useMemo(
    () =>
      MAP_LOCATIONS.map((loc) => {
        const [x, y] = projectLatLng(loc.lat, loc.lng);
        return { ...loc, x, y, label: loc.labelKey ? t(loc.labelKey) : asLocalizedText(loc.name, lang) };
      }),
    [t, lang]
  );

  if (!shown) return null;

  const tour = shown.tours?.[0];
  const places = tour ? [] : (shown.places || []).slice(0, 3);
  const photo = tour?.img || places[0]?.img;
  const regionLocations = locations.filter((loc) => loc.region === active);

  return (
    <>
      <div className="gt-land-map">
        <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} className="gt-land-svg" aria-hidden="true">
          {inBrowser && (
            <>
              <path d={LAND} className="gt-land-slab" />
              <g>
                {Object.entries(REGION_PATHS).map(([code, d]) => {
                  const info = byCode[code];
                  return (
                    <path
                      key={code}
                      d={d}
                      className={`gt-land-region${info ? " is-open" : ""}${info?.tourCount > 0 ? " has-tours" : ""}`}
                      onClick={info ? () => choose(code) : undefined}
                    />
                  );
                })}
              </g>
              <path key={active} d={REGION_PATHS[active]} className="gt-land-raised" />
              {locations.map((loc) => (
                <circle
                  key={loc.id}
                  cx={loc.x}
                  cy={loc.y}
                  r="3.6"
                  className={`gt-land-pin${loc.region === active ? " is-raised" : ""}`}
                  onClick={() => choose(loc.region)}
                >
                  <title>{loc.label}</title>
                </circle>
              ))}
            </>
          )}
        </svg>

        <div ref={names} className="gt-land-names" role="group" aria-label={t("homepage.mapHint")} data-active={active}>
          {regions.map((region) => (
            <button
              key={region.code}
              type="button"
              className={`gt-land-name${region.tourCount > 0 ? " has-tours" : ""}`}
              style={labelStyle(region.code)}
              data-code={region.code}
              aria-pressed={region.code === active}
              aria-label={region.tourCount > 0 ? `${region.name}, ${interpolate(t("homepage.regionTours"), { count: region.tourCount })}` : undefined}
              onClick={() => choose(region.code)}
            >
              <span>{region.name}</span>
              {region.tourCount > 0 && <b>{region.tourCount}</b>}
            </button>
          ))}
        </div>
      </div>

      <aside className="gt-land-panel" aria-live="polite">
        {photo && (
          <div className="gt-land-photo">
            <Image key={photo} src={photo} alt="" fill sizes="(max-width: 760px) 92vw, 320px" />
          </div>
        )}
        <div className="gt-land-body">
          <h3>{shown.name}</h3>
          {shown.desc && <p>{shown.desc}</p>}

          {tour ? (
            <div className="gt-land-tour">
              <Link href={tour.href} prefetch={false}>{tour.title}</Link>
              <p>
                {tour.meta && <span>{tour.meta}</span>}
                {tour.price && (
                  <span className="gt-land-price">
                    <TourPrice price={tour.price} lang={lang} variant="card" showBadge={false} />{" "}
                    {tour.priceLabel}
                  </span>
                )}
              </p>
            </div>
          ) : (
            <p className="gt-land-ask">{t("homepage.mapLegendRequest")}</p>
          )}

          {places.length > 0 && (
            <ul className="gt-land-links">
              {places.map((place) => (
                <li key={place.id}><Link href={place.href} prefetch={false}>{place.title}</Link></li>
              ))}
            </ul>
          )}

          {regionLocations.length > 0 && (
            <ul className="gt-land-links">
              {regionLocations.map((loc) => (
                <li key={loc.id}>
                  <LocationIcon size={15} />
                  {loc.href ? <Link href={getLocalizedHref(loc.href, lang)} prefetch={false}>{loc.label}</Link> : <span>{loc.label}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {shown.tourCount > 0 ? (
          <Link href={shown.href} className="gt-btn gt-btn--gold gt-btn--block">
            {t("homepage.destViewTours")} ({shown.tourCount})
            <ArrowRightIcon size={17} />
          </Link>
        ) : (
          <a href={shown.href} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--wa gt-btn--block">
            <WhatsAppIcon size={18} />
            {t("homepage.destAsk")}
          </a>
        )}
      </aside>
    </>
  );
}
