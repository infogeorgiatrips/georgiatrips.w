"use client";

// An inline <script> for the document <head> that runs from the server HTML,
// before the first paint. When React renders the layout again in the browser
// (e.g. switching language), a <script> it creates would never run anyway and
// React warns about it ("Encountered a script tag…"); there it is rendered as
// an inert data block (type="text/plain") instead, which React accepts.
// suppressHydrationWarning: the type differs between server and browser on
// purpose, and hydration keeps the server's (already executed) element.
export default function InlineScript({ code }) {
  return (
    <script
      type={typeof window === "undefined" ? undefined : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: code }}
    />
  );
}
