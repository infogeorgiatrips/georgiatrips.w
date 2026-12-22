import Link from "next/link";
import { getLocalizedHref } from "../../lib/siteConfig";
import { routeLabel, routePagePath } from "../../lib/transfers/routePages";

const VEHICLE_COLUMNS = ["sedan", "minivan", "jeep", "sprinter"];

// Every transfer route with its distance, time and prices, one table per
// starting point. Rendered on the server: plain HTML, no JavaScript.
export default function RouteTables({ groups, copy, lang }) {
  return groups.map((group) => (
    <div key={group.key} className="transfer-routes-group" id={`from-${group.key}`}>
      <h3 className="transfer-routes-title">{group.title}</h3>
      {group.note ? <p className="transfer-routes-note">{group.note}</p> : null}
      <div className="landing-table-wrap" tabIndex={0} role="region" aria-label={group.title}>
        <table className="landing-table transfer-routes-table">
          <thead>
            <tr>
              <th scope="col">{copy.routeHeader}</th>
              {VEHICLE_COLUMNS.map((key) => (
                <th key={key} scope="col">{copy.vehicles[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.routes.map(({ route, quote }) => (
              <tr key={route.slug}>
                <th scope="row">
                  <Link href={getLocalizedHref(routePagePath(route), lang)} prefetch={false}>
                    {routeLabel(route, lang)}
                  </Link>
                  <small><bdi>{quote.km} km</bdi> · <bdi>{quote.duration}</bdi></small>
                </th>
                {VEHICLE_COLUMNS.map((key) => (
                  <td key={key} className="price-val" dir="ltr">{quote.fares[key] != null ? `₾${quote.fares[key]}` : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {group.link ? (
        <p className="transfer-routes-more">
          <Link href={getLocalizedHref(group.link, lang)} prefetch={false}>{copy.linkLabel}</Link>
        </p>
      ) : null}
    </div>
  ));
}
