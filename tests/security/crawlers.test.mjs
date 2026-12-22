// Search engines must keep full access; unwanted scrapers are turned away.
import { test } from "node:test";
import assert from "node:assert/strict";
import robots from "../../app/robots.js";
import { detectBot, BLOCKED_BOTS } from "../../app/lib/security.js";

const ua = (value) => new Request("https://www.georgiatrips.ge/", { headers: { "user-agent": value } });

test("robots.txt: everyone may crawl the site, except /admin and /api", () => {
  const { rules } = robots();
  const all = rules.find((r) => r.userAgent === "*");
  assert.equal(all.allow, "/");
  assert.deepEqual(all.disallow, ["/admin", "/admin/", "/api/"]);
});

test("robots.txt: no search engine is on the blocked list", () => {
  for (const name of ["googlebot", "bingbot", "applebot", "duckduckbot", "yandex", "google-inspectiontool"]) {
    assert.equal(BLOCKED_BOTS.includes(name), false, name);
  }
});

test("detectBot: Google, Bing and AI search crawlers are allowed, scrapers blocked", () => {
  for (const value of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0)",
  ]) {
    const info = detectBot(ua(value));
    assert.equal(info?.blocked, false, value);
    assert.notEqual(info?.suspicious, true, value);
  }
  assert.equal(detectBot(ua("Mozilla/5.0 (compatible; SemrushBot/7~bl)"))?.blocked, true);
  assert.equal(detectBot(ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0")), null);
});
