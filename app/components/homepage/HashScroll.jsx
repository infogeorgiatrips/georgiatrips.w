"use client";

import { useEffect } from "react";

// "Plan my trip" and the footer's FAQ link point at sections of the homepage.
// Coming from another page, the loading screen (loading.js) is shown first, so
// Next.js looks for the section before it exists and stays at the top. This
// finishes the jump once the homepage is on screen.
export default function HashScroll() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return undefined;
    const frame = requestAnimationFrame(() => {
      if (window.scrollY === 0) document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
