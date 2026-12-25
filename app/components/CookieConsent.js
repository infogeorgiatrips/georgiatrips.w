"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useLanguage } from "../lib/i18n/LanguageContext";
import { getLocalizedHref } from "../lib/siteConfig";
import { SETTINGS_EVENT, saveConsent } from "../lib/consent";
import { useConsent } from "../lib/useConsent";

// Names every tracker the site can start (lib/analytics.js) and what it is for:
// a consent only covers what the visitor was told. Changing the list means
// asking again (see readConsent) and updating the privacy policy.
const TEXTS = {
  ka: {
    title: "Cookie ფაილები საიტზე",
    desc: "თქვენი თანხმობით ვიყენებთ Google Analytics-ს ვიზიტების სტატისტიკისთვის და Meta Pixel-ს, რომ Facebook-სა და Instagram-ზე ჩვენი რეკლამა გავზომოთ და გაჩვენოთ. თანხმობამდე ორივე გამორთულია. დეტალები: ",
    privacy: "კონფიდენციალობის პოლიტიკა",
    accept: "თანხმობა",
    decline: "უარი",
    current: { granted: "ახლანდელი არჩევანი: თანხმობა.", declined: "ახლანდელი არჩევანი: უარი." },
  },
  en: {
    title: "Cookies on this site",
    desc: "With your permission we use Google Analytics for visit statistics and Meta Pixel to measure our ads on Facebook and Instagram and show them to you. Both stay off until you accept. Details: ",
    privacy: "Privacy Policy",
    accept: "Accept",
    decline: "Decline",
    current: { granted: "Your current choice: accepted.", declined: "Your current choice: declined." },
  },
  ru: {
    title: "Файлы cookie на сайте",
    desc: "С вашего согласия мы используем Google Analytics для статистики посещений и Meta Pixel, чтобы оценивать нашу рекламу в Facebook и Instagram и показывать её вам. До согласия они выключены. Подробнее: ",
    privacy: "Политика конфиденциальности",
    accept: "Принять",
    decline: "Отклонить",
    current: { granted: "Ваш текущий выбор: принято.", declined: "Ваш текущий выбор: отклонено." },
  },
  tr: {
    title: "Bu sitede çerezler",
    desc: "İzninizle ziyaret istatistikleri için Google Analytics'i, Facebook ve Instagram'daki reklamlarımızı ölçmek ve size göstermek için Meta Pixel'i kullanıyoruz. Siz kabul edene kadar ikisi de kapalıdır. Ayrıntılar: ",
    privacy: "Gizlilik Politikası",
    accept: "Kabul et",
    decline: "Reddet",
    current: { granted: "Şu anki seçiminiz: kabul edildi.", declined: "Şu anki seçiminiz: reddedildi." },
  },
  ar: {
    title: "ملفات تعريف الارتباط في هذا الموقع",
    desc: "بموافقتكم نستخدم Google Analytics لإحصاءات الزيارات وMeta Pixel لقياس إعلاناتنا على فيسبوك وإنستغرام وعرضها لكم. ويبقى كلاهما متوقفاً حتى توافقوا. التفاصيل: ",
    privacy: "سياسة الخصوصية",
    accept: "موافق",
    decline: "رفض",
    current: { granted: "خياركم الحالي: موافق.", declined: "خياركم الحالي: رفض." },
  },
};

// Consent is only ever recorded from an explicit click. The previous mobile
// behaviour auto-accepted after 10 seconds, which is not consent.
export default function CookieConsent() {
  const { lang } = useLanguage();
  const consent = useConsent();
  const [due, setDue] = useState(false); // shortly after the page appeared
  const [reopened, setReopened] = useState(false); // from "Cookie settings"
  const bannerRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => setDue(true), 800);
    const reopen = () => {
      openerRef.current = document.activeElement;
      setReopened(true);
    };
    window.addEventListener(SETTINGS_EVENT, reopen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(SETTINGS_EVENT, reopen);
    };
  }, []);

  // Opened by the visitor: keyboard and screen reader users are taken to it.
  // The first, uninvited appearance leaves the focus where it is.
  useEffect(() => {
    if (reopened) bannerRef.current?.focus();
  }, [reopened]);

  const decide = (value) => {
    setReopened(false);
    saveConsent(value);
    openerRef.current?.focus?.();
    openerRef.current = null;
  };

  if (!reopened && !(due && consent === null)) return null;

  const t = TEXTS[lang] || TEXTS.ka;

  return (
    <aside
      ref={bannerRef}
      tabIndex={-1}
      aria-label={t.title}
      style={{
        outline: "none",
        position: "fixed",
        bottom: "calc(1rem + var(--gt-mobile-bar-offset, 0px))",
        left: "1rem",
        right: "1rem",
        maxWidth: "440px",
        margin: "0 auto",
        zIndex: 9999,
        background: "#ffffff",
        color: "#0c2740",
        padding: "1rem 1.2rem",
        borderRadius: "14px",
        boxShadow: "0 18px 40px -18px rgba(31, 45, 61, 0.35)",
        border: "1px solid #dce7ef",
        animation: "gt-fade-up 0.35s ease both",
      }}
    >
      <strong style={{ display: "block", fontSize: "0.95rem", fontWeight: 700, marginBottom: "0.35rem" }}>{t.title}</strong>
      <p style={{ fontSize: "0.84rem", color: "#526477", lineHeight: 1.5, margin: "0 0 0.85rem 0" }}>
        {t.desc}
        <Link href={getLocalizedHref("/privacy-policy", lang)} style={{ color: "#1767ae", textDecoration: "underline" }}>
          {t.privacy}
        </Link>
        {reopened && consent && <strong style={{ display: "block", marginTop: "0.4rem" }}>{t.current[consent]}</strong>}
      </p>
      <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end" }}>
        <button
          type="button"
          onClick={() => decide("declined")}
          style={{
            background: "transparent",
            color: "#31475d",
            border: "1px solid #c3d3e0",
            minHeight: "44px",
            padding: "0 1rem",
            borderRadius: "9px",
            fontSize: "0.86rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {t.decline}
        </button>
        <button
          type="button"
          onClick={() => decide("granted")}
          style={{
            background: "#1767ae",
            color: "#ffffff",
            border: "none",
            minHeight: "44px",
            padding: "0 1.2rem",
            borderRadius: "9px",
            fontSize: "0.86rem",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {t.accept}
        </button>
      </div>
    </aside>
  );
}
