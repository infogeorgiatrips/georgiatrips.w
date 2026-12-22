"use client";

import Link from "next/link";
import Navbar from "../Navbar";
import Footer from "../Footer";
import PageHero from "../PageHero";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { getLocalizedHref } from "../../lib/siteConfig";

const NOT_FOUND_TEXTS = {
  ka: {
    title: "გვერდი ვერ მოიძებნა",
    desc: "სამწუხაროდ, თქვენ მიერ მოთხოვნილი გვერდი არ არსებობს ან გადატანილია სხვა მისამართზე.",
    homeBtn: "მთავარ გვერდზე დაბრუნება",
    toursBtn: "ტურების დათვალიერება",
    transfersBtn: "ტრანსფერები",
  },
  en: {
    title: "Page Not Found",
    desc: "Sorry, the page you are looking for does not exist or has been moved.",
    homeBtn: "Return to Home",
    toursBtn: "Explore Tours",
    transfersBtn: "Book Transfer",
  },
  ru: {
    title: "Страница не найдена",
    desc: "К сожалению, запрашиваемая страница не существует или была перемещена.",
    homeBtn: "На главную",
    toursBtn: "Смотреть туры",
    transfersBtn: "Трансферы",
  },
  tr: {
    title: "Sayfa Bulunamadı",
    desc: "Maalesef aradığınız sayfa mevcut değil veya başka bir adrese taşınmış.",
    homeBtn: "Ana Sayfaya Dön",
    toursBtn: "Turları Keşfet",
    transfersBtn: "Transfer Rezervasyonu",
  },
  ar: {
    title: "الصفحة غير موجودة",
    desc: "عذراً، الصفحة التي تبحث عنها غير موجودة أو تم نقلها إلى عنوان آخر.",
    homeBtn: "العودة للرئيسية",
    toursBtn: "استكشاف الجولات",
    transfersBtn: "حجز توصيلة",
  },
};

export default function NotFoundContent() {
  const { lang } = useLanguage();
  const t = NOT_FOUND_TEXTS[lang] || NOT_FOUND_TEXTS.ka;

  return (
    <>
      <Navbar />
      <main>
        <PageHero title={t.title} subtitle={t.desc} image="/hero.webp" alt="">
          <div className="gt-404-actions">
            <Link href={getLocalizedHref("/tours", lang)} className="gt-btn gt-btn--cta gt-btn--lg" prefetch={false}>{t.toursBtn}</Link>
            <Link href={getLocalizedHref("/transfers", lang)} className="gt-btn gt-btn--ghost-light gt-btn--lg" prefetch={false}>{t.transfersBtn}</Link>
            <Link href={getLocalizedHref("/", lang)} className="gt-btn gt-btn--ghost-light gt-btn--lg" prefetch={false}>{t.homeBtn}</Link>
          </div>
        </PageHero>
      </main>
      <Footer />
    </>
  );
}
