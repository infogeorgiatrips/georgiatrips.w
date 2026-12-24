import Image from "next/image";
import Link from "next/link";
import { formatRegionName } from "../../lib/placesMeta";
import { ArrowRightIcon, WhatsAppIcon } from "../Icons";

// The last section of the catalog: "can't find your route?" beside four tall
// photos of different parts of the country. `photos` comes from
// routePhotos() on the server, so the season is the page's, not the browser's.
export default function CustomRoute({ photos, lang, t, planHref, waHref }) {
  return (
    <section className="gt-sides" aria-labelledby="custom-route-title">
      <div className="gt-container gt-sides-grid">
        <div className="gt-sides-copy">
          <h2 id="custom-route-title">{t("homepage.customTitle")}</h2>
          <p>{t("homepage.customText")}</p>
          <div className="gt-sides-actions">
            <Link href={planHref} className="gt-sides-btn" prefetch={false}>
              {t("homepage.customCta")}
              <ArrowRightIcon size={20} />
            </Link>
            <a href={waHref} target="_blank" rel="noopener noreferrer" className="gt-sides-btn gt-sides-btn--line">
              <WhatsAppIcon size={20} />
              WhatsApp
            </a>
          </div>
        </div>
        <ul className="gt-sides-photos">
          {photos.map(({ key, src, position }) => (
            <li key={key}>
              <Image src={src} alt="" fill sizes="(max-width: 700px) 440px, 800px" quality={70} loading="lazy" style={{ objectPosition: position }} />
              <span>{key === "Adjara" ? formatRegionName("აჭარა", lang) : t(`homepage.heroSlide${key}`)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
