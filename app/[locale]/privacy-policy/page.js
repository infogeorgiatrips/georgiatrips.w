"use client";

import React from "react";
import Link from "next/link";
import Navbar from "../../components/Navbar";
import Footer from "../../components/Footer";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { openCookieSettings } from "../../lib/consent";

const CONTENT = {
  ka: {
    title: "კონფიდენციალობის პოლიტიკა",
    updated: "ბოლო განახლება: 2026 წლის დეკემბერი",
    intro: "GeorgiaTrips პატივს სცემს თქვენს კონფიდენციალობას და იცავს თქვენს პერსონალურ მონაცემებს. წინამდებარე პოლიტიკა განმარტავს, თუ როგორ ვაგროვებთ, ვიყენებთ და ვიცავთ თქვენს ინფორმაციას.",
    s1Title: "1. ინფორმაციის შეგროვება",
    s1Desc: "ტურის ან ტრანსფერის დაჯავშნისას ვაგროვებთ იმ ინფორმაციას, რომელიც ამისთვის არის საჭირო: სახელს, ტელეფონის ნომერს, ელ-ფოსტასა და ფრენის მონაცემებს. თქვენი თანხმობით ვაგროვებთ ვიზიტების სტატისტიკასაც (იხ. მე-3 პუნქტი).",
    s2Title: "2. ინფორმაციის გამოყენება",
    s2Desc: "თქვენი მონაცემები გამოიყენება მხოლოდ შეკვეთის დასადასტურებლად, მომსახურების უზრუნველსაყოფად და თქვენთან დასაკავშირებლად (მაგ. WhatsApp-ის ან ელ-ფოსტის მეშვეობით).",
    s3Title: "3. Cookie ფაილები და სტატისტიკა",
    s3Desc: "საიტის მუშაობისთვის საჭირო მონაცემები (ენა, ვალუტა, ანგარიშში შესვლა, თქვენს ჯავშანზე წვდომა) თქვენს ბრაუზერში ინახება. Google Analytics (ვიზიტების სტატისტიკა) და Meta Pixel (Facebook-სა და Instagram-ზე ჩვენი რეკლამის გაზომვა და საიტის სტუმრებისთვის ჩვენება) მხოლოდ მაშინ ირთვება, თუ დააჭერთ „თანხმობას“. ისინი საკუთარ cookie ფაილებს ინახავენ და Google და Meta იღებენ მონაცემებს თქვენი ვიზიტის შესახებ, მაგალითად ნანახ გვერდებს, მოწყობილობის ტიპსა და IP მისამართს. თანხმობის შემთხვევაში ჯავშანს რეკლამის კლიკის იდენტიფიკატორიც ერთვის, თუ საიტზე რეკლამიდან მოხვედით. უარის შემთხვევაში ეს ყველაფერი გამორთულია. არჩევანი ნებისმიერ დროს შეგიძლიათ შეცვალოთ:",
    s4Title: "4. მესამე მხარეები",
    s4Desc: "ჩვენ არ ვყიდით თქვენს პირად მონაცემებს. მათ ვუზიარებთ მხოლოდ ტურის ორგანიზებისთვის აუცილებელ პარტნიორებს (მაგ. მძღოლსა და გიდს) და მე-3 და მე-5 პუნქტებში ჩამოთვლილ სერვისებს.",
    s5Title: "5. შეტყობინებები (WhatsApp, Messenger, Instagram)",
    s5Desc: "როცა მოგვწერთ WhatsApp-ზე, Facebook Messenger-ზე ან Instagram-ზე, ვიღებთ თქვენს სახელს ან მომხმარებლის სახელს, ანგარიშის იდენტიფიკატორს და შეტყობინების შინაარსს. მათ ვიყენებთ მხოლოდ თქვენთვის პასუხის გასაცემად და ტურის ორგანიზებისთვის. შეტყობინებები ინახება დაცულ ადმინისტრაციულ პანელში (Vercel, Neon). პასუხებს წერს ჩვენი გუნდი ან ვირტუალური ასისტენტი Google Gemini-ს გამოყენებით, გუნდი კი შეტყობინებებს იღებს Telegram-ითაც. ამ მონაცემებს რეკლამისთვის არ ვიყენებთ.",
    s6Title: "6. მონაცემების წაშლა",
    s6Desc: "მიმოწერის ან სხვა პერსონალური მონაცემების წასაშლელად მოგვწერეთ infogeorgiatrips@gmail.com-ზე და მიუთითეთ ანგარიში, რომლითაც დაგვიკავშირდით. მოთხოვნას შევასრულებთ 30 დღის განმავლობაში.",
    backHome: "← მთავარ გვერდზე დაბრუნება",
  },
  en: {
    title: "Privacy Policy",
    updated: "Last Updated: December 2026",
    intro: "GeorgiaTrips respects your privacy and is committed to protecting your personal data. This policy outlines how we collect, use, and safeguard your information.",
    s1Title: "1. Information We Collect",
    s1Desc: "When you book a tour or transfer, we collect the information needed for it: your name, phone number, email address and flight details. With your consent we also collect visit statistics (see section 3).",
    s2Title: "2. How We Use Information",
    s2Desc: "Your information is used strictly to confirm your bookings, organize transportation/guiding, and communicate with you via WhatsApp or email.",
    s3Title: "3. Cookies & Statistics",
    s3Desc: "What the site needs to work (language, currency, sign-in, access to your booking) is stored in your browser. Google Analytics (visit statistics) and Meta Pixel (measuring our ads on Facebook and Instagram and showing them to visitors of this site) start only if you press “Accept”. They set their own cookies, and Google and Meta receive data about your visit, such as the pages you view, your device type and your IP address. If you accept and came from an ad, the ad click identifier is also saved with your booking. If you decline, all of this stays off. You can change your choice at any time:",
    s4Title: "4. Third Parties & Data Security",
    s4Desc: "We never sell your personal data. We share it only with partners needed to fulfill tour services (e.g., the driver and the guide) and with the service providers listed in sections 3 and 5.",
    s5Title: "5. Messages (WhatsApp, Messenger, Instagram)",
    s5Desc: "When you message us on WhatsApp, Facebook Messenger or Instagram, we receive your name or username, your account identifier and the content of your messages. We use them only to reply to you and to arrange your trip. Messages are stored in our secured admin panel (Vercel, Neon). Replies are written by our team or by a virtual assistant using Google Gemini, and our team also receives messages through Telegram. We do not use this data for advertising.",
    s6Title: "6. Data Deletion",
    s6Desc: "To delete your conversation or other personal data, email infogeorgiatrips@gmail.com and tell us which account you contacted us from. We will complete your request within 30 days.",
    backHome: "← Back to Home",
  },
  ru: {
    title: "Политика конфиденциальности",
    updated: "Последнее обновление: Декабрь 2026",
    intro: "GeorgiaTrips уважает вашу конфиденциальность и защищает ваши персональные данные. Настоящая политика описывает сбор и использование информации.",
    s1Title: "1. Сбор информации",
    s1Desc: "При бронировании тура или трансфера мы собираем данные, которые для этого нужны: имя, номер телефона, email и детали рейса. С вашего согласия мы также собираем статистику посещений (см. раздел 3).",
    s2Title: "2. Использование данных",
    s2Desc: "Данные используются исключительно для подтверждения заказа, связи с вами и качественного оказания туристических услуг.",
    s3Title: "3. Файлы cookie и статистика",
    s3Desc: "Данные, необходимые для работы сайта (язык, валюта, вход в аккаунт, доступ к вашему бронированию), хранятся в вашем браузере. Google Analytics (статистика посещений) и Meta Pixel (оценка нашей рекламы в Facebook и Instagram и её показ посетителям сайта) включаются, только если вы нажмёте «Принять». Они сохраняют собственные файлы cookie, а Google и Meta получают данные о вашем визите, например просмотренные страницы, тип устройства и IP-адрес. Если вы дали согласие и пришли по рекламе, вместе с бронированием сохраняется и идентификатор клика по ней. При отказе всё это выключено. Изменить выбор можно в любое время:",
    s4Title: "4. Безопасность и третьи лица",
    s4Desc: "Мы не продаем ваши личные данные. Мы передаем их только партнерам, необходимым для организации тура (например, водителю и гиду), и сервисам, указанным в разделах 3 и 5.",
    s5Title: "5. Сообщения (WhatsApp, Messenger, Instagram)",
    s5Desc: "Когда вы пишете нам в WhatsApp, Facebook Messenger или Instagram, мы получаем ваше имя или имя пользователя, идентификатор аккаунта и содержание сообщений. Мы используем их только для ответа вам и организации поездки. Сообщения хранятся в защищенной панели администратора (Vercel, Neon). Отвечает наша команда или виртуальный ассистент на основе Google Gemini, а также команда получает сообщения через Telegram. Мы не используем эти данные для рекламы.",
    s6Title: "6. Удаление данных",
    s6Desc: "Чтобы удалить переписку или другие личные данные, напишите на infogeorgiatrips@gmail.com и укажите аккаунт, с которого вы с нами связывались. Мы выполним запрос в течение 30 дней.",
    backHome: "← На главную",
  },
  tr: {
    title: "Gizlilik Politikası",
    updated: "Son Güncelleme: Aralık 2026",
    intro: "GeorgiaTrips gizliliğinize saygı duyar ve kişisel verilerinizi korumayı taahhüt eder.",
    s1Title: "1. Bilgi Toplama",
    s1Desc: "Tur veya transfer rezervasyonunda bunun için gereken bilgileri topluyoruz: isim, telefon, e-posta ve uçuş bilgileri. İzninizle ziyaret istatistiklerini de topluyoruz (bkz. 3. bölüm).",
    s2Title: "2. Bilgilerin Kullanımı",
    s2Desc: "Verileriniz yalnızca rezervasyon onayları ve sizinle iletişim kurmak amacıyla kullanılır.",
    s3Title: "3. Çerezler ve İstatistikler",
    s3Desc: "Sitenin çalışması için gerekenler (dil, para birimi, oturum, rezervasyonunuza erişim) tarayıcınızda saklanır. Google Analytics (ziyaret istatistikleri) ve Meta Pixel (Facebook ve Instagram reklamlarımızın ölçülmesi ve site ziyaretçilerine gösterilmesi) yalnızca “Kabul et” düğmesine basarsanız başlar. Kendi çerezlerini kaydederler; Google ve Meta da görüntülediğiniz sayfalar, cihaz türü ve IP adresi gibi ziyaret verilerini alır. Kabul ettiyseniz ve bir reklamdan geldiyseniz, reklam tıklama kimliği de rezervasyonunuzla birlikte kaydedilir. Reddederseniz bunların hepsi kapalı kalır. Seçiminizi istediğiniz zaman değiştirebilirsiniz:",
    s4Title: "4. Üçüncü Taraflar",
    s4Desc: "Kişisel verileriniz asla satılmaz. Yalnızca turun düzenlenmesi için gerekli iş ortaklarıyla (ör. şoför ve rehber) ve 3. ve 5. bölümlerde belirtilen hizmetlerle paylaşılır.",
    s5Title: "5. Mesajlar (WhatsApp, Messenger, Instagram)",
    s5Desc: "Bize WhatsApp, Facebook Messenger veya Instagram üzerinden yazdığınızda adınızı veya kullanıcı adınızı, hesap kimliğinizi ve mesaj içeriğinizi alırız. Bunları yalnızca size yanıt vermek ve seyahatinizi düzenlemek için kullanırız. Mesajlar güvenli yönetim panelimizde (Vercel, Neon) saklanır. Yanıtları ekibimiz veya Google Gemini kullanan sanal asistan yazar; ekibimiz mesajları Telegram üzerinden de alır. Bu verileri reklam için kullanmayız.",
    s6Title: "6. Verilerin Silinmesi",
    s6Desc: "Yazışmanızı veya diğer kişisel verilerinizi silmek için infogeorgiatrips@gmail.com adresine yazın ve bize ulaştığınız hesabı belirtin. Talebinizi 30 gün içinde yerine getiririz.",
    backHome: "← Ana Sayfaya Dön",
  },
  ar: {
    title: "سياسة الخصوصية",
    updated: "آخر تحديث: ديسمبر 2026",
    intro: "تحترم GeorgiaTrips خصوصيتكم وتلتزم بحماية بياناتكم الشخصية بالكامل.",
    s1Title: "1. المعلومات التي نجمعها",
    s1Desc: "عند حجز جولة أو توصيل نجمع المعلومات اللازمة لذلك: الاسم والهاتف والبريد الإلكتروني وبيانات الرحلة الجوية. وبموافقتكم نجمع أيضاً إحصاءات الزيارات (انظر القسم 3).",
    s2Title: "2. كيفية استخدام المعلومات",
    s2Desc: "تُستخدم معلوماتكم حصرياً لتأكيد الحجوزات والتواصل معكم عبر واتساب أو البريد الإلكتروني.",
    s3Title: "3. ملفات تعريف الارتباط والإحصاءات",
    s3Desc: "تُحفظ في متصفحكم البيانات اللازمة لعمل الموقع (اللغة والعملة وتسجيل الدخول والوصول إلى حجزكم). أما Google Analytics (إحصاءات الزيارات) وMeta Pixel (قياس إعلاناتنا على فيسبوك وإنستغرام وعرضها لزوار الموقع) فلا يعملان إلا إذا ضغطتم «موافق». وهما يحفظان ملفات تعريف ارتباط خاصة بهما، وتتلقى Google وMeta بيانات عن زيارتكم مثل الصفحات التي تشاهدونها ونوع الجهاز وعنوان IP. وإذا وافقتم وكنتم قد وصلتم من إعلان، يُحفظ معرّف النقر على الإعلان مع حجزكم. وإذا رفضتم يبقى كل ذلك متوقفاً. يمكنكم تغيير خياركم في أي وقت:",
    s4Title: "4. الأمان والأطراف الثالثة",
    s4Desc: "نحن لا نبيع بياناتكم الشخصية. نشاركها فقط مع الشركاء اللازمين لتنظيم الجولة (مثل السائق والمرشد) ومع الخدمات المذكورة في القسمين 3 و5.",
    s5Title: "5. الرسائل (WhatsApp وMessenger وInstagram)",
    s5Desc: "عندما تراسلوننا عبر WhatsApp أو Facebook Messenger أو Instagram، نتلقى اسمكم أو اسم المستخدم ومعرّف الحساب ومحتوى الرسائل. نستخدمها فقط للرد عليكم وتنظيم رحلتكم. تُحفظ الرسائل في لوحة الإدارة المؤمَّنة لدينا (Vercel وNeon). يكتب الردود فريقنا أو مساعد افتراضي يعمل بتقنية Google Gemini، كما يتلقى فريقنا الرسائل عبر Telegram. لا نستخدم هذه البيانات للإعلانات.",
    s6Title: "6. حذف البيانات",
    s6Desc: "لحذف محادثتكم أو بياناتكم الشخصية الأخرى، راسلونا على infogeorgiatrips@gmail.com وحددوا الحساب الذي تواصلتم معنا منه. سننفذ طلبكم خلال 30 يوماً.",
    backHome: "← العودة للرئيسية",
  },
};

export default function PrivacyPolicyPage() {
  const { lang, t: dict } = useLanguage();
  const t = CONTENT[lang] || CONTENT.ka;

  return (
    <>
      <Navbar />
      <main style={{ padding: "7rem 1.5rem 5rem 1.5rem", minHeight: "80vh", background: "var(--bg, #f8fafc)" }}>
        <div style={{ maxWidth: "800px", margin: "0 auto", background: "#ffffff", padding: "3rem 2.5rem", borderRadius: "20px", boxShadow: "0 10px 30px rgba(0,0,0,0.05)" }}>
          <Link href={`/${lang}`} style={{ color: "var(--gt-primary, #1767ae)", fontWeight: 700, textDecoration: "none", display: "inline-block", marginBottom: "1.5rem" }}>
            {t.backHome}
          </Link>
          <h1 style={{ fontSize: "2.25rem", fontWeight: 800, color: "var(--gt-ink, #0c2740)", marginBottom: "0.5rem" }}>{t.title}</h1>
          <p style={{ color: "var(--text-muted, #64748b)", fontSize: "0.9rem", marginBottom: "2rem" }}>{t.updated}</p>
          <p style={{ fontSize: "1.05rem", lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "2rem" }}>{t.intro}</p>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s1Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "1.5rem" }}>{t.s1Desc}</p>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s2Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "1.5rem" }}>{t.s2Desc}</p>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s3Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "0.25rem" }}>{t.s3Desc}</p>
          <button type="button" onClick={openCookieSettings} className="gt-link" style={{ minHeight: "44px", padding: 0, border: 0, background: "none", font: "inherit", fontWeight: 700, cursor: "pointer" }}>
            {dict("footer.cookieSettings")}
          </button>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s4Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "1.5rem" }}>{t.s4Desc}</p>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s5Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "1.5rem" }}>{t.s5Desc}</p>

          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--gt-ink, #0c2740)", marginTop: "1.5rem", marginBottom: "0.5rem" }}>{t.s6Title}</h2>
          <p style={{ lineHeight: 1.7, color: "var(--text, #334155)", marginBottom: "1.5rem" }}>{t.s6Desc}</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
