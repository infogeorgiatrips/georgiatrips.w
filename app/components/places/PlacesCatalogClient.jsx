"use client";

import React, { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Navbar from "../Navbar";
import Footer from "../Footer";
import PlacesMosaic, { PLACES_PER_PAGE } from "./PlacesMosaic";
import PlacesPager from "./PlacesPager";
import { GEORGIA_REGIONS, formatRegionName } from "../../lib/placesMeta";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { interpolate } from "../../lib/i18n/translateCore";
import { matchesMultiLang } from "../../lib/toursShared";
import { ChevronDownIcon, SearchIcon } from "../Icons";

export default function PlacesCatalogClient({ initialPlaces = [], heroImage }) {
  const { t, lang } = useLanguage();
  const [places] = useState(initialPlaces);
  const [region, setRegion] = useState("all");
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const resultsRef = useRef(null);

  // Regions that have places come first, with their count; the empty ones
  // stay in the list, dimmed, so nobody lands on an empty result.
  const regionOptions = useMemo(() => {
    const counts = new Map();
    places.forEach((place) => counts.set(place.region, (counts.get(place.region) || 0) + 1));
    // Places outside Georgia (the Batumi - Turkey day trip) are listed too.
    return [...new Set([...GEORGIA_REGIONS, ...counts.keys()])].filter(Boolean)
      .map((name) => ({ name, count: counts.get(name) || 0 }))
      .sort((a, b) => (b.count > 0) - (a.count > 0));
  }, [places]);

  const filtered = useMemo(() => {
    const items = places.filter((place) => {
      if (region !== "all" && place.region !== region) return false;
      if (filter === "popular" && !place.isPopular) return false;
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchTitle = matchesMultiLang(place.title, q);
        const matchDesc = matchesMultiLang(place.desc, q);
        const matchRegion = matchesMultiLang(place.region, q);
        if (!matchTitle && !matchDesc && !matchRegion) return false;
      }
      return true;
    });
    if (filter === "new") {
      return [...items].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    }
    return items;
  }, [places, region, filter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PLACES_PER_PAGE));
  const visiblePlaces = filtered.slice((page - 1) * PLACES_PER_PAGE, page * PLACES_PER_PAGE);

  const showResults = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const goToPage = (next) => {
    setPage(next);
    showResults();
  };

  const resetAll = () => {
    setRegion("all");
    setFilter("all");
    setSearchQuery("");
    setPage(1);
  };

  const filterTabs = [
    { value: "all", label: t("placesPage.all") },
    { value: "new", label: t("placesPage.new") },
    { value: "popular", label: t("placesPage.popular") },
  ];

  return (
    <div className="places-page">
      <Navbar active="places" />
      <main>
        {/* 1. The window: one photo in a rounded frame, the title and the search on it */}
        <header className="gt-window">
          <div className="gt-window-photo">
            <Image src={heroImage} alt="" fill sizes="(max-width: 767px) 54rem, 100vw" quality={75} loading="eager" fetchPriority="high" />
          </div>
          <div className="gt-window-copy">
            <h1>{t("placesPage.title")}</h1>
            <p>{t("placesPage.subtitle")}</p>
            <form
              className="gt-window-search"
              role="search"
              aria-label={t("placesPage.searchPlaceholder")}
              onSubmit={(e) => { e.preventDefault(); showResults(); }}
            >
              <label className="gt-window-field">
                <SearchIcon size={22} />
                <span className="gt-sr-only">{t("placesPage.searchPlaceholder")}</span>
                <input
                  type="search"
                  placeholder={t("placesPage.searchPlaceholder")}
                  value={searchQuery}
                  enterKeyHint="search"
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label className="gt-window-field gt-window-field--region">
                <span className="gt-sr-only">{t("placesPage.region")}</span>
                <select
                  value={region}
                  onChange={(event) => {
                    setRegion(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">{t("placesPage.allRegions")}</option>
                  {regionOptions.map(({ name, count }) => (
                    <option key={name} value={name} disabled={count === 0}>
                      {count > 0 ? `${formatRegionName(name, lang)} (${count})` : formatRegionName(name, lang)}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={18} />
              </label>
              <button type="submit">{t("common.search")}</button>
            </form>
          </div>
        </header>

        <section className="places-catalog-section" ref={resultsRef}>
          <div className="gt-container">
            <div className="gt-places-head">
              <h2 aria-live="polite">{interpolate(t("placesPage.count"), { count: filtered.length })}</h2>
              <div className="gt-places-tabs">
                {filterTabs.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={filter === item.value}
                    onClick={() => {
                      setFilter(item.value);
                      setPage(1);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length > 0 ? (
              <>
                <PlacesMosaic places={visiblePlaces} lang={lang} />
                <PlacesPager page={page} total={totalPages} onChange={goToPage} t={t} />
              </>
            ) : (
              <div className="places-state">
                <h2>{t(places.length > 0 ? "placesPage.nothingFound" : "placesPage.noPlacesYet")}</h2>
                {places.length > 0 && (
                  <>
                    <p>{t("placesPage.noPlacesDesc")}</p>
                    <button type="button" className="gt-places-reset" onClick={resetAll}>{t("placesPage.showAll")}</button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
