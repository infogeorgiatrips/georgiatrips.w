import React from "react";
import { BRAND_ICONS } from "./Icons";

// Brand glyphs for the social links (footer, contact blocks). Kept apart from
// Icons.js because these are filled logos, not stroke UI icons.
// The drawings live in one file the browser caches (BRAND_ICONS): about 7 KB of
// paths written into every page was paid for on each page read at Vercel.
function Glyph({ id, size = 16, className = "", ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" focusable="false" {...props}>
      <use href={`${BRAND_ICONS}#${id}`} />
    </svg>
  );
}

export function FacebookGlyph(props) {
  return <Glyph id="facebook" {...props} />;
}

export function InstagramGlyph(props) {
  return <Glyph id="instagram" {...props} />;
}

export function TikTokGlyph(props) {
  return <Glyph id="tiktok" {...props} />;
}

export function YouTubeGlyph(props) {
  return <Glyph id="youtube" {...props} />;
}

export function LinkedInGlyph(props) {
  return <Glyph id="linkedin" {...props} />;
}

export function TelegramGlyph(props) {
  return <Glyph id="telegram" {...props} />;
}

export function WhatsAppGlyph(props) {
  return <Glyph id="whatsapp" {...props} />;
}
