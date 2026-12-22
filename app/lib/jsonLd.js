// JSON-LD for <script type="application/ld+json" dangerouslySetInnerHTML>.
// "<" is escaped, so a title or text containing "</script>" cannot end the
// script and put its own HTML into the page. Search engines read it the same.
export function jsonLdHtml(data) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}
