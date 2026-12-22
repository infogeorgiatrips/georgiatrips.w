import Image from "next/image";
import Blade from "./site/Blade";
import "../styles/page-hero.css";

// Header of the inner pages (tours, places, transfers, hotels): the title on
// the brand blue, the photo clean beside it, the logo's blade between them.
// On phones the photo sits on top and the blade becomes its lower edge.
//
// `compact` is for catalog pages where the results, not the banner, are the
// point: the header stays short so filters and the first cards are visible.
export default function PageHero({
  title = "",
  subtitle = "",
  image = "/mestia.webp",
  alt = "",
  children = null,
  compact = false,
}) {
  return (
    <header className={`page-hero${compact ? " page-hero--compact" : ""}`}>
      <HeroStage image={image} alt={alt} />
      <div className="page-hero-inner">
        <div className="page-hero-content">
          <h1 className="page-hero-title">{title}</h1>
          {subtitle && <p className="page-hero-sub">{subtitle}</p>}
          {children}
        </div>
      </div>
    </header>
  );
}

// The photo and its blade edge, also used by the landing pages' heroes.
export function HeroStage({ image, alt = "" }) {
  return (
    <div className="page-hero-stage" aria-hidden={alt ? undefined : "true"}>
      <Image src={image} alt={alt} fill sizes="(max-width: 900px) 100vw, 56vw" quality={75} loading="eager" fetchPriority="high" />
      <Blade edge="side" />
      <Blade edge="under" />
    </div>
  );
}
