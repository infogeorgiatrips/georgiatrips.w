"use client";

import { interpolate } from "../../lib/i18n/translateCore";
import { ArrowRightIcon } from "../Icons";

// First, last and the pages around the current one; a gap where some are left out.
function pageList(page, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const start = Math.min(Math.max(page - 1, 2), total - 3);
  const middle = [start, start + 1, start + 2].filter((n) => n > 1 && n < total);
  return [1, ...(middle[0] > 2 ? ["before"] : []), ...middle, ...(middle.at(-1) < total - 1 ? ["after"] : []), total];
}

export default function PlacesPager({ page, total, onChange, t }) {
  if (total < 2) return null;
  return (
    <nav className="gt-pager" aria-label={interpolate(t("placesPage.pageOf"), { page, total })}>
      <button type="button" className="gt-pager-step gt-pager-prev" disabled={page === 1} onClick={() => onChange(page - 1)}>
        <ArrowRightIcon size={20} />
        <span>{t("placesPage.prevPage")}</span>
      </button>
      <ol>
        {pageList(page, total).map((item) => (
          <li key={item}>
            {typeof item === "number" ? (
              <button type="button" aria-current={item === page ? "page" : undefined} onClick={() => onChange(item)}>{item}</button>
            ) : (
              <span aria-hidden="true">…</span>
            )}
          </li>
        ))}
      </ol>
      <button type="button" className="gt-pager-step gt-pager-next" disabled={page === total} onClick={() => onChange(page + 1)}>
        <span>{t("placesPage.nextPage")}</span>
        <ArrowRightIcon size={20} />
      </button>
    </nav>
  );
}
