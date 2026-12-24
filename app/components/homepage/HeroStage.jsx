"use client";

import Image from "next/image";
import { useState } from "react";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import HeroSearch from "./HeroSearch";

// Homepage hero: one large photo, a row of printed photo cards and the search.
// A card changes the photo and sets the search region; choosing a region in
// the search changes the photo when there is one for it. Only the first photo
// loads with the page (it is the LCP image). Another one is requested when its
// card is pointed at or chosen, and is shown once it has arrived, so the
// crossfade never reveals a blank frame.
export default function HeroStage({ slides = [], initial = 0, regionCounts, departures, children }) {
  const { t } = useLanguage();
  const [region, setRegion] = useState("all");
  const [picked, setPicked] = useState(initial);
  const [requested, setRequested] = useState(() => new Set([initial]));
  const [loaded, setLoaded] = useState(() => new Set([initial]));
  const [shown, setShown] = useState(initial);

  const request = (index) => setRequested((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));

  const pick = (index) => {
    setPicked(index);
    request(index);
    if (loaded.has(index)) setShown(index);
  };

  const onLoaded = (index) => {
    setLoaded((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
    if (index === picked) setShown(index);
  };

  const onRegionChange = (value) => {
    setRegion(value);
    const index = slides.findIndex((slide) => slide.region === value);
    if (index >= 0) pick(index);
  };

  return (
    <>
      <div className="gt-hero-stage">
        {slides.map((slide, index) => requested.has(index) && (
          <Image
            key={slide.src}
            src={slide.src}
            alt={index === shown ? slide.alt : ""}
            aria-hidden={index === shown ? undefined : true}
            fill
            quality={75}
            // 80vw keeps a 3x phone on the 1080px file instead of the 1920px one.
            sizes="(max-width: 900px) 80vw, 100vw"
            loading="eager"
            fetchPriority={index === initial ? "high" : "auto"}
            onLoad={() => onLoaded(index)}
            className={`gt-hero-img${index === shown ? " is-active" : ""}`}
            style={{ objectPosition: slide.position }}
          />
        ))}
      </div>

      <div className="gt-container gt-hero-inner">
        <div className="gt-hero-copy">{children}</div>
        <div className="gt-hero-cards" role="group" aria-label={t("hero.destination")}>
          {slides.map((slide, index) => (
            <button
              key={slide.src}
              type="button"
              className="gt-hero-card"
              aria-pressed={index === picked}
              onPointerEnter={() => request(index)}
              onFocus={() => request(index)}
              onClick={() => { setRegion(slide.region); pick(index); }}
            >
              <Image src={slide.card} alt="" width={132} height={132} unoptimized />
              <span>{slide.name}</span>
            </button>
          ))}
        </div>
        <HeroSearch region={region} onRegionChange={onRegionChange} regionCounts={regionCounts} departures={departures} />
      </div>
    </>
  );
}
