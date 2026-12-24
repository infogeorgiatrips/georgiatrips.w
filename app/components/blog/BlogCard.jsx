import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, ClockIcon } from "../Icons";

// Article card for the "more guides" row under an article. Takes plain strings
// (card.href, card.readLabel, labels), never the article texts.
export default function BlogCard({ card, labels, eager = false, headingLevel = 3 }) {
  const href = card.href;
  const Heading = `h${headingLevel}`;

  return (
    <article className="blog-card">
      <Link href={href} className="blog-card-media" tabIndex={-1} aria-hidden="true" prefetch={false}>
        {card.cover && (
          <Image
            src={card.cover.src}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
            priority={eager}
            style={{ objectFit: "cover", objectPosition: card.cover.position }}
          />
        )}
        <span className="blog-chip blog-chip--on-photo">{labels.categories[card.category]}</span>
      </Link>
      <div className="blog-card-body">
        <Heading className="blog-card-title">
          <Link href={href} prefetch={false}>{card.title}</Link>
        </Heading>
        <p className="blog-card-excerpt">{card.excerpt}</p>
        <div className="blog-card-foot">
          <span className="blog-meta">
            <ClockIcon size={15} />
            {card.readLabel}
          </span>
          <Link href={href} className="blog-card-more" prefetch={false}>
            {labels.readMore}
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}
