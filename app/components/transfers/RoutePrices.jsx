import Image from "next/image";
import Link from "next/link";
import { getLocalizedHref } from "../../lib/siteConfig";
import { locationName, routeLabel, routePagePath } from "../../lib/transfers/routePages";
import { ChevronRightIcon } from "../Icons";

const VEHICLES = ["sedan", "minivan", "jeep", "sprinter"];

// Prices of every transfer route: a photo with the starting points on one
// side, the list for the chosen one on the other. Rendered on the server and
// switched by plain radio buttons (:has() in transfers.css), so it needs no
// JavaScript and all prices are in the HTML. `photos` comes from farePhotos().
export default function RoutePrices({ groups, photos, copy, lang, seasonText }) {
  return (
    <section id="popular-routes" className="gt-fares" aria-labelledby="popular-routes-title">
      <div className="gt-fares-grid">
        <div className="gt-fares-side">
          <div className="gt-fares-pick">
            {/* Landscape photos fill a tall column, so they need more than its width. */}
            {groups.map(({ key }) => (
              <Image key={key} src={photos[key].src} alt="" fill sizes="(max-width: 899px) 440px, 1080px" quality={70} loading="lazy" data-from={key} style={{ objectPosition: photos[key].position }} />
            ))}
            <div>
              <h2 id="popular-routes-title">{copy.routesTitle}</h2>
              <p>{copy.routesDesc}</p>
            </div>
            <fieldset className="gt-fares-from">
              <legend className="gt-sr-only">{copy.fromLabel}</legend>
              {groups.map(({ key }, i) => (
                <label key={key} id={`from-${key}`}>
                  <input type="radio" name="fares-from" value={key} defaultChecked={i === 0} />
                  {copy.tabs[key]}
                </label>
              ))}
            </fieldset>
          </div>
        </div>

        <div className="gt-fares-main">
          <fieldset className="gt-fares-cars">
            <legend className="gt-sr-only">{copy.vehicleLabel}</legend>
            {VEHICLES.map((key, i) => (
              <label key={key}>
                <input type="radio" name="fares-car" value={key} defaultChecked={i === 0} />
                {copy.vehicles[key]}
              </label>
            ))}
          </fieldset>

          {groups.map((group) => (
            <div key={group.key} className="gt-fares-group" data-from={group.key}>
              <h3 className="gt-sr-only">{group.title}</h3>
              <ul>
                {group.routes.map(({ route, quote }) => (
                  <li key={route.slug}>
                    <Link href={getLocalizedHref(routePagePath(route), lang)} prefetch={false}>
                      <span className="gt-fares-name">
                        {/* The starting point is already chosen; it is repeated only where it differs. */}
                        <b>{route.from === group.main ? locationName(route.to, lang) : routeLabel(route, lang)}</b>
                        <small><bdi>{quote.km} {copy.km}</bdi>{lang === "ar" ? "، " : ", "}<bdi>{quote.duration}</bdi></small>
                      </span>
                      <strong dir="ltr">
                        {VEHICLES.map((key) => (
                          <span key={key} data-car={key}>{quote.fares[key] != null ? `₾${quote.fares[key]}` : "—"}</span>
                        ))}
                      </strong>
                      <ChevronRightIcon size={20} />
                    </Link>
                  </li>
                ))}
              </ul>
              {group.note ? <p>{group.note}</p> : null}
              {group.link ? (
                <p><Link href={getLocalizedHref(group.link, lang)} prefetch={false}>{copy.linkLabel}</Link></p>
              ) : null}
            </div>
          ))}
          <p>{copy.routesHint}</p>
          {seasonText ? <p>{seasonText}</p> : null}
        </div>
      </div>
    </section>
  );
}
