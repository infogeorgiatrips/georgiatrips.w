"use client";

import Image from "next/image";
import Link from "next/link";
import { formatRegionName } from "../../lib/placesMeta";
import { asLocalizedText } from "../../lib/toursShared";
import { getLocalizedHref } from "../../lib/siteConfig";
import { placePath } from "../../lib/slugs";

// Tiles by number of places on the page, so the wall always closes without a
// hole: B = 2x2, W = 2x1, S = 1x1 of four columns, X = the full width. On
// phones (two columns) B and W take a row and the S tiles come in pairs.
const PATTERNS = ["", "X", "BB", "BWW", "BSSW", "BSSSS", "BWWWSS", "BSSWSSW", "BSSWSSSS", "BSSSSSSSS", "BSSWWWSSSS", "BSSWSSWSSSS"];

export const PLACES_PER_PAGE = PATTERNS.length - 1;

const SIZES = {
  X: "(max-width: 1240px) 100vw, 1200px",
  B: "(max-width: 899px) 100vw, 600px",
  W: "(max-width: 899px) 100vw, 600px",
  S: "(max-width: 899px) 50vw, 300px",
};

export default function PlacesMosaic({ places, lang }) {
  const pattern = PATTERNS[places.length] || PATTERNS[PLACES_PER_PAGE];
  return (
    <ul className="gt-mosaic">
      {places.map((place, index) => {
        const size = pattern[index] || "S";
        return (
          <li key={place.id} className={`gt-mosaic-tile is-${size.toLowerCase()}`}>
            <Link href={getLocalizedHref(placePath(place), lang)} prefetch={false}>
              {place.img && <Image src={place.img} alt="" fill sizes={SIZES[size]} />}
              <h3>{asLocalizedText(place.title, lang)}</h3>
              <span>{formatRegionName(asLocalizedText(place.region, lang), lang)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
