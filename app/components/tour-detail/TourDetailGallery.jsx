"use client";

import { useState } from "react";
import Image from "next/image";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { interpolate } from "../../lib/i18n/translateCore";
import { asLocalizedText } from "../../lib/toursShared";
import { preloadLightboxPhoto } from "./TourLightbox";

// Long galleries (some tours have 20+ photos) start with six photos, which fill
// whole rows at two and three columns, and open fully on request.
const INITIAL_PHOTOS = 6;

export default function TourDetailGallery({ tour, resolvePhotoPlaceTitle, openLightbox }) {
  const { t, lang } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const photos = Array.isArray(tour.gallery) ? tour.gallery : [];
  if (!photos.length) return null;

  const title = asLocalizedText(tour.title, lang);
  const visible = expanded ? photos : photos.slice(0, INITIAL_PHOTOS);

  return (
    <article className="tp-block" id="tour-gallery">
      <div className="tp-head">
        <div>
          <h2>{t("tourDetail.galleryTitle")}</h2>
          <p className="tp-sub">{t("tourDetail.gallerySubtitle")}</p>
        </div>
      </div>

      <div className="tp-body">
        <div className="tp-gallery">
          {visible.map((src, idx) => {
            const place = resolvePhotoPlaceTitle(src, idx);
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                className="tp-gallery-item"
                style={{ position: "relative" }}
                onClick={() => openLightbox(idx)}
                onPointerEnter={() => preloadLightboxPhoto(src)}
                onTouchStart={() => preloadLightboxPhoto(src)}
                aria-label={`${place || `${title} ${idx + 1}`} — ${t("tourDetail.enlarge")}`}
              >
                <Image src={src} alt={place || `${title} ${idx + 1}`} fill sizes="(max-width: 768px) 50vw, 300px" style={{ objectFit: "cover" }} />
                {place && <span className="tp-gallery-place">{place}</span>}
              </button>
            );
          })}
        </div>

        {photos.length > INITIAL_PHOTOS && (
          <button
            type="button"
            className="gt-btn gt-btn--outline tp-gallery-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? t("tourDetail.showFewerPhotos") : interpolate(t("tourDetail.showAllPhotos"), { count: photos.length })}
          </button>
        )}
      </div>
    </article>
  );
}
