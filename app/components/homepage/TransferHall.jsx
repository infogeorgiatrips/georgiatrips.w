"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowRightIcon, LuggageIcon, UsersIcon } from "../Icons";

// One vehicle on the floor at a time, with its own fare on every route. All
// texts and fares arrive ready from the server; this only switches vehicles.
export default function TransferHall({ head, vehicles, routes, labels, bookHref }) {
  const [active, setActive] = useState("minivan");
  const current = vehicles.find((v) => v.key === active) || vehicles[0];

  return (
    <div className="gt-hall-grid">
      <div className="gt-hall-main">
        {head}

        <div className="gt-hall-stage" aria-hidden="true">
          {vehicles.map((v) => (
            <span key={v.key} className={`gt-hall-car gt-hall-car--${v.key}${v === current ? " is-active" : ""}`}>
              <Image src={v.img} alt="" fill sizes="(max-width: 1023px) 92vw, 46vw" />
            </span>
          ))}
        </div>

        <p className="gt-hall-name" aria-live="polite">
          <strong>{current.name}</strong>
          <span><UsersIcon size={18} />{current.pax}</span>
          <span><LuggageIcon size={18} />{current.bags}</span>
        </p>

        <div className="gt-hall-tabs" role="group" aria-label={labels.choose}>
          {vehicles.map((v) => (
            <button key={v.key} type="button" aria-pressed={v === current} onClick={() => setActive(v.key)}>
              <Image src={v.img} alt="" width={96} height={54} />
              <span>{v.name.replace(/^VIP\s+/, "")}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="gt-hall-card">
        <h3>{labels.routes}</h3>
        <ul>
          {routes.map((r) => (
            <li key={r.slug}>
              <Link href={r.href} prefetch={false}>
                <span>
                  <strong>{r.label}</strong>
                  <small>{r.meta}</small>
                </span>
                {r.fares[current.key] != null && <b dir="ltr">₾{r.fares[current.key]}</b>}
              </Link>
            </li>
          ))}
        </ul>
        <p>{labels.note}</p>
        <Link href={bookHref} className="gt-btn gt-btn--gold">
          {labels.book}
          <ArrowRightIcon size={17} />
        </Link>
      </div>
    </div>
  );
}
