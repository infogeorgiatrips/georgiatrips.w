"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

function Card({ card, labels, big = false, first = false, sizes }) {
  return (
    <Link href={card.href} className={big ? "gt-paper-big" : "gt-paper-small"} prefetch={false}>
      <span className="gt-paper-photo">
        {card.cover && (
          <Image
            src={card.cover.src}
            alt=""
            fill
            sizes={sizes}
            loading={first ? "eager" : "lazy"}
            fetchPriority={first ? "high" : "auto"}
            style={{ objectPosition: card.cover.position }}
          />
        )}
      </span>
      <span className="gt-paper-text">
        <h2>{card.title}</h2>
        {big && <span className="gt-paper-excerpt">{card.excerpt}</span>}
        <span className="gt-paper-meta">
          <span>{labels.categories[card.category]}</span>
          <span>{card.readLabel}</span>
        </span>
      </span>
    </Link>
  );
}

// The blog page itself: its title, the categories and all articles, laid out like a newspaper page: one big article between two
// columns of small ones. A category shows its few articles side by side. Every
// article is in the server HTML, so crawlers see them all.
export default function BlogFilter({ title, cards, leadSlug, categories, labels }) {
  const [active, setActive] = useState("all");
  const used = categories.filter((category) => cards.some((card) => card.category === category));
  const shown = cards.filter((card) => card.category === active);

  const lead = cards.find((card) => card.slug === leadSlug) || cards[0];
  const others = cards.filter((card) => card !== lead);
  const half = Math.ceil(others.length / 2);
  const columns = [others.slice(0, half), others.slice(half)].filter((column) => column.length);

  return (
    <>
      <header className="gt-paper-head">
        <h1 id="blog-list-title">{title}</h1>
        {used.length > 1 && (
          <div className="gt-paper-tabs" role="group" aria-labelledby="blog-list-title">
            {["all", ...used].map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={active === category}
                onClick={() => setActive(category)}
              >
                {category === "all" ? labels.all : labels.categories[category]}
              </button>
            ))}
          </div>
        )}
      </header>
      {active === "all" ? (
        <div className="gt-paper">
          <Card card={lead} labels={labels} big first sizes="(max-width: 1179px) 100vw, 50rem" />
          {columns.map((column) => (
            <ul key={column[0].slug}>
              {column.map((card) => (
                <li key={card.slug}>
                  <Card card={card} labels={labels} sizes="12rem" />
                </li>
              ))}
            </ul>
          ))}
        </div>
      ) : (
        <ul className="gt-paper-picked">
          {shown.map((card) => (
            <li key={card.slug}>
              <Card card={card} labels={labels} big sizes="(max-width: 699px) 100vw, 45rem" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
