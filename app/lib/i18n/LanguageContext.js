"use client";

import { createContext, use, useContext, useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { isRtlLanguage, SUPPORTED_LANGUAGES } from "./locale";
import { lookup } from "./translateCore";

// Each language's messages are a file of their own under /_next/static, never a
// prop from the root layout: as a prop they were written into the HTML of every
// page (46-94 KB, half of a place page), and Vercel bills each read of a cached
// page by its size (2026-12: 1M ISR reads used up in about two weeks). A static
// file is not an ISR read, and browsers keep it from page to page.
// Every language has every key (tests/seo/payload.test.mjs), so no language
// needs the Georgian file as well.
const LOCALE_LOADERS = {
  ka: () => import("./locales/ka").then((m) => m.ka),
  en: () => import("./locales/en").then((m) => m.en),
  ru: () => import("./locales/ru").then((m) => m.ru),
  tr: () => import("./locales/tr").then((m) => m.tr),
  ar: () => import("./locales/ar").then((m) => m.ar),
};

// Renders nothing. next/dynamic puts a preload link for the file in the HTML,
// so it downloads together with the page's other scripts, not after them.
const Nothing = () => null;
const PRELOAD = {
  ka: dynamic(() => import("./locales/ka").then(() => Nothing)),
  en: dynamic(() => import("./locales/en").then(() => Nothing)),
  ru: dynamic(() => import("./locales/ru").then(() => Nothing)),
  tr: dynamic(() => import("./locales/tr").then(() => Nothing)),
  ar: dynamic(() => import("./locales/ar").then(() => Nothing)),
};

const loaded = new Map(); // lang -> messages
const loading = new Map(); // lang -> promise of messages

function loadMessages(lang) {
  if (!loading.has(lang)) {
    loading.set(
      lang,
      LOCALE_LOADERS[lang]().then(
        (messages) => {
          loaded.set(lang, messages);
          return messages;
        },
        (err) => {
          loading.delete(lang); // the next call tries again
          throw err;
        }
      )
    );
  }
  return loading.get(lang);
}

const LanguageContext = createContext(null);
const STORAGE_KEY = "gt_language";

function getInitialLanguage(fallback = "ka") {
  if (typeof window === "undefined") return fallback;

  // 1. Check URL query param ?lang=ru
  try {
    const params = new URLSearchParams(window.location.search);
    const qLang = params.get("lang");
    if (qLang && SUPPORTED_LANGUAGES.includes(qLang)) return qLang;
  } catch (_) {}

  // 2. Check path segment e.g. /ru/...
  try {
    const pathLang = window.location.pathname.split("/").filter(Boolean)[0];
    if (pathLang && SUPPORTED_LANGUAGES.includes(pathLang)) return pathLang;
  } catch (_) {}

  // 3. Check document.cookie
  try {
    const match = document.cookie.match(/(?:^|;\s*)gt_language=([^;]+)/);
    if (match && SUPPORTED_LANGUAGES.includes(match[1])) {
      return match[1];
    }
  } catch (_) {}

  // 4. Check localStorage
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch (_) {}

  return fallback;
}

export function LanguageProvider({ children, initialLang = "ka" }) {
  // Waits for the page's language, on the server and while hydrating (the
  // visitor sees the server's HTML meanwhile), so no text is ever a bare key.
  const initialMessages = loaded.get(initialLang) ?? use(loadMessages(initialLang));
  const [lang, setLangState] = useState(initialLang);
  const [hydrated, setHydrated] = useState(false);
  const [catalog, setCatalog] = useState({ lang: initialLang, messages: initialMessages });
  const Preload = PRELOAD[initialLang];

  useEffect(() => {
    if (catalog.lang === lang) return;
    let cancelled = false;
    loadMessages(lang)
      .then((loaded) => {
        if (!cancelled) setCatalog({ lang, messages: loaded });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lang, catalog]);

  useEffect(() => {
    const detected = getInitialLanguage(initialLang);
    if (detected && detected !== lang) {
      setLangState(detected);
    }
    try {
      localStorage.setItem(STORAGE_KEY, detected || initialLang);
      document.cookie = `gt_language=${detected || initialLang};path=/;max-age=31536000;samesite=lax`;
    } catch (_) {}
    setHydrated(true);
  }, [initialLang]);

  // Sync DOM attributes (<html lang> and <html dir>) whenever lang changes
  useEffect(() => {
    if (typeof document !== "undefined") {
      const isRtl = isRtlLanguage(lang);
      document.documentElement.lang = lang;
      document.documentElement.dir = isRtl ? "rtl" : "ltr";
      document.documentElement.setAttribute("lang", lang);
      document.documentElement.setAttribute("dir", isRtl ? "rtl" : "ltr");

      if (isRtl) {
        document.documentElement.classList.add("rtl");
        document.body?.classList.add("rtl");
      } else {
        document.documentElement.classList.remove("rtl");
        document.body?.classList.remove("rtl");
      }
    }
  }, [lang]);

  const changeLanguage = useCallback((newLang) => {
    if (!SUPPORTED_LANGUAGES.includes(newLang)) return;
    setLangState(newLang);

    try {
      localStorage.setItem(STORAGE_KEY, newLang);
      document.cookie = `gt_language=${newLang};path=/;max-age=31536000;samesite=lax`;
    } catch (_) {}

    if (typeof document !== "undefined") {
      const isRtl = isRtlLanguage(newLang);
      document.documentElement.lang = newLang;
      document.documentElement.dir = isRtl ? "rtl" : "ltr";
      if (isRtl) {
        document.documentElement.classList.add("rtl");
        document.body?.classList.add("rtl");
      } else {
        document.documentElement.classList.remove("rtl");
        document.body?.classList.remove("rtl");
      }
    }
  }, []);

  /**
   * Translation function.
   * Usage: t("nav.home") => "Home" (if lang is "en")
   */
  const currentMessages = catalog.messages;
  const t = useCallback((key, fallback) => lookup(currentMessages, key, fallback), [currentMessages]);

  const value = {
    lang,
    setLang: changeLanguage,
    t,
    hydrated,
    isRtl: isRtlLanguage(lang),
    isRTL: isRtlLanguage(lang),
    dir: isRtlLanguage(lang) ? "rtl" : "ltr",
    // Convenience flags
    isGeorgian: lang === "ka",
    isEnglish: lang === "en",
    isRussian: lang === "ru",
    isTurkish: lang === "tr",
    isArabic: lang === "ar",
  };

  return (
    <LanguageContext.Provider value={value}>
      <Preload />
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: "ka",
      setLang: () => {},
      t: (key, fallback) => fallback ?? key,
      hydrated: false,
      isRtl: false,
      isRTL: false,
      dir: "ltr",
      isGeorgian: true,
      isEnglish: false,
      isRussian: false,
      isTurkish: false,
      isArabic: false,
    };
  }
  return ctx;
}
