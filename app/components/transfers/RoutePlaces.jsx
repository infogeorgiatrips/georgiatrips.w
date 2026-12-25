import Link from "next/link";
import Image from "next/image";
import { getLocalizedHref } from "../../lib/siteConfig";
import { placePath } from "../../lib/slugs";
import { asLocalizedText } from "../../lib/toursShared";
import { formatRegionName } from "../../lib/placesMeta";

// Photo cards of the site's own places on a transfer route page: along the
// road, and at its end.
export default function RoutePlaces({ places, title, text, open, lang }) {
  if (!places.length) return null;
  return (
    <section className="landing-section">
      <div className="landing-section-header">
        <h2 className="landing-section-title">{title}</h2>
        {text && <p className="landing-section-desc">{text}</p>}
      </div>
      <div className="landing-tours-grid">
        {places.map((place) => (
          <Link key={place.id} href={getLocalizedHref(placePath(place), lang)} className="landing-tour-card" prefetch={false}>
            <div className="landing-tour-img-wrap">
              <Image src={place.img || "/adjara.jpg"} alt="" fill sizes="(max-width: 768px) 100vw, 380px" className="landing-tour-img" />
            </div>
            <div className="landing-tour-body">
              <h3 className="landing-tour-title">{asLocalizedText(place.title, lang)}</h3>
              <div className="landing-tour-footer">
                <span>{formatRegionName(asLocalizedText(place.region, lang), lang)}</span>
                <span className="landing-tour-cta">{open}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
