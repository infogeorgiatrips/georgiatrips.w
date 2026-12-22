"use client";

import { useLanguage } from "../../lib/i18n/LanguageContext";
import { WA_LINK, PHONE_DISPLAY, TELEGRAM_LINK, TELEGRAM_HANDLE, INSTAGRAM_LINK, INSTAGRAM_HANDLE } from "../../lib/shared";
import { ArrowRightIcon } from "../Icons";
import { InstagramGlyph, TelegramGlyph, WhatsAppGlyph } from "../SocialIcons";

const CHANNELS = [
  { name: "WhatsApp", value: PHONE_DISPLAY, url: WA_LINK, Icon: WhatsAppGlyph },
  { name: "Telegram", value: TELEGRAM_HANDLE, url: TELEGRAM_LINK, Icon: TelegramGlyph },
  { name: "Instagram", value: INSTAGRAM_HANDLE, url: INSTAGRAM_LINK, Icon: InstagramGlyph },
];

export default function TourDetailPromoBanners() {
  const { t } = useLanguage();

  return (
    <section className="gt-section gt-section--navy tp-ask" aria-labelledby="tour-ask-title">
      <div className="gt-container tp-ask-grid">
        <div>
          <h2 id="tour-ask-title" className="gt-h2">{t("tourDetail.promoTitle")}</h2>
          <p className="gt-lead">{t("tourDetail.promoSubtitle")}</p>
        </div>
        <ul className="tp-channels">
          {CHANNELS.map(({ name, value, url, Icon }) => (
            <li key={name}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <Icon size={24} />
                <span className="tp-channel-name">{name}</span>
                <span className="tp-channel-value" dir="ltr">{value}</span>
                <ArrowRightIcon size={18} />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
