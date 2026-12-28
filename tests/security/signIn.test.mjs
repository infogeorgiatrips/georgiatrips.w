// The Google / Facebook sign-in window is served from our own domain
// (/__/auth). A Cross-Origin-Opener-Policy header on it cuts it off from the
// login page, and every sign-in ends as "cancelled" (2026-12).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp");
const { default: nextConfig } = await import("../../next.config.mjs");

async function headersFor(path) {
  const found = {};
  for (const rule of await nextConfig.headers()) {
    if (rule.has || rule.missing) continue;
    if (!pathToRegexp(rule.source, [], { sensitive: false, delimiter: "/" }).test(path)) continue;
    for (const { key, value } of rule.headers) found[key.toLowerCase()] = value;
  }
  return found;
}

test("the sign-in window keeps its link to the login page", async () => {
  for (const path of ["/__/auth/handler", "/__/auth/iframe", "/__/auth/handler.js"]) {
    const headers = await headersFor(path);
    assert.equal(headers["cross-origin-opener-policy"], undefined, path);
    assert.equal(headers["x-frame-options"], "SAMEORIGIN", path);
  }
});

test("every page of the site is still isolated from windows it opens", async () => {
  for (const path of ["/", "/login", "/admin", "/ka", "/en/tours/batumi", "/booking/abc"]) {
    const headers = await headersFor(path);
    assert.equal(headers["cross-origin-opener-policy"], "same-origin-allow-popups", path);
    assert.equal(headers["x-content-type-options"], "nosniff", path);
  }
});
