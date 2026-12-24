import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FARE_PHOTOS, HEADER_PHOTOS, HERO_SLIDES, HOTELS_PHOTOS, ROUTE_PHOTOS, SEASON_PHOTOS, WHY_PHOTOS, headerPhoto, heroSlides, routePhotos } from "../../app/lib/seasonPhotos.js";

const variants = JSON.parse(fs.readFileSync(new URL("../../app/lib/localImageVariants.json", import.meta.url), "utf8"));
const inPublic = (src) => fs.existsSync(new URL(`../../public${src}`, import.meta.url));

test("headers show snow from December to February only", () => {
  for (const day of ["2026-12-01", "2027-01-15", "2027-02-28"]) {
    assert.equal(headerPhoto("tours", day), HEADER_PHOTOS.tours.winter);
    assert.equal(heroSlides(day), HERO_SLIDES.winter);
    assert.equal(routePhotos(day), ROUTE_PHOTOS.winter);
  }
  for (const day of ["2027-03-01", "2027-07-10", "2027-11-30"]) {
    assert.equal(headerPhoto("tours", day), HEADER_PHOTOS.tours.all);
    assert.equal(heroSlides(day), HERO_SLIDES.all);
    assert.equal(routePhotos(day), ROUTE_PHOTOS.all);
  }
});

test("every season photo exists and has its smaller sizes", () => {
  const photos = Object.values(HEADER_PHOTOS).flatMap((p) => Object.values(p));
  for (const slide of Object.values(HERO_SLIDES).flat()) {
    photos.push(slide.src);
    assert.ok(inPublic(slide.card), slide.card);
  }
  photos.push(...Object.values(FARE_PHOTOS).flatMap((p) => Object.values(p)).map((p) => p.src));
  photos.push(...Object.values(ROUTE_PHOTOS).flat().map((p) => p.src));
  photos.push(...Object.values(SEASON_PHOTOS).map((p) => p.src));
  photos.push(...Object.values(HOTELS_PHOTOS).map((p) => p.src));
  photos.push(...Object.values(WHY_PHOTOS).map((p) => p.src));
  for (const src of photos) {
    assert.ok(inPublic(src), src);
    assert.ok(variants[src]?.length, `no variants: ${src}`);
    for (const w of variants[src]) assert.ok(inPublic(`/img-opt${src.replace(/\.\w+$/, "")}-${w}.webp`), `${src} ${w}`);
  }
});
