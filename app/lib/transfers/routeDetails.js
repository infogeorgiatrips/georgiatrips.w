/**
 * What makes one transfer page (/<locale>/transfers/<slug>) different from the
 * next: how the driver meets the passenger there, the site's own places beside
 * the road and at its end, and the guide worth reading before the trip.
 *
 * The service facts (waiting, stops, child seats, cancellation) are the
 * owner's rules in priceList.js; the words match the transfers page.
 */

// Place page slugs. `along`: beside the road or a short detour from it;
// `there`: in or right next to the destination. A place that is no longer on
// the site is skipped by routeTrip().
export const ROUTE_PLACES = {
  "batumi-airport-to-batumi": { there: ["batumi-boulevard", "old-batumi", "ali-and-nino-batumi"] },
  "batumi-to-tbilisi": {
    along: ["petra-fortress", "bagrati-cathedral", "uplistsikhe"],
    there: ["old-city-of-tbilisi", "narikala-castle", "bridge-of-peace"],
  },
  "batumi-to-tbilisi-airport": { along: ["ureki-magnetic-sands", "bagrati-cathedral", "mtskheta"] },
  "batumi-to-kutaisi-airport": { along: ["petra-fortress", "shekvetili-dendrological-park", "ureki-magnetic-sands"] },
  "batumi-to-kutaisi": {
    along: ["kobuleti", "shekvetili-dendrological-park", "ureki-magnetic-sands"],
    there: ["bagrati-cathedral", "white-bridge", "cave-of-prometheus"],
  },
  "batumi-to-gudauri": { along: ["bagrati-cathedral", "zhinvali-reservoir", "ananur-castle"], there: ["panorama-of-gudauri"] },
  "batumi-to-kazbegi": {
    along: ["uplistsikhe", "ananur-castle", "panorama-of-gudauri"],
    there: ["trinity-of-gerget", "gveleti-waterfall", "darial-monastery"],
  },
  "batumi-to-borjomi": { along: ["ureki-magnetic-sands", "bagrati-cathedral"] },
  "batumi-to-bakuriani": { along: ["petra-fortress", "bagrati-cathedral"] },
  "batumi-to-mestia": { along: ["petra-fortress", "shekvetili-dendrological-park", "ureki-magnetic-sands"] },
  "batumi-to-martvili": {
    along: ["shekvetili-musicians-park", "ureki-magnetic-sands"],
    there: ["martvili-canyon", "martvili-dormition-monastery", "martvili-tea-factory"],
  },
  "batumi-to-kobuleti": { along: ["batumi-botanical-garden", "chakvi", "petra-fortress"], there: ["kobuleti"] },
  "batumi-to-ureki-shekvetili": {
    along: ["batumi-botanical-garden", "petra-fortress", "kobuleti"],
    there: ["ureki-magnetic-sands", "shekvetili-dendrological-park", "shekvetili-musicians-park"],
  },
  "batumi-to-sarpi-border": { along: ["gonio-apsaros-fortress", "gonio-cross", "kvariati"], there: ["sarpi", "sarpi-convent"] },
  "kutaisi-airport-to-batumi": {
    along: ["ureki-magnetic-sands", "kobuleti", "petra-fortress"],
    there: ["batumi-boulevard", "old-batumi", "batumi-botanical-garden"],
  },
  "kutaisi-airport-to-tbilisi": {
    along: ["bagrati-cathedral", "uplistsikhe", "mtskheta"],
    there: ["narikala-castle", "old-city-of-tbilisi", "trinity-cathedral"],
  },
  "kutaisi-airport-to-kutaisi": { there: ["bagrati-cathedral", "kolkheti-fountain", "cave-of-prometheus"] },
  "kutaisi-airport-to-bakuriani": { along: ["bagrati-cathedral"] },
  "kutaisi-airport-to-gudauri": { along: ["bagrati-cathedral", "uplistsikhe", "ananur-castle"], there: ["panorama-of-gudauri"] },
  "kutaisi-airport-to-kazbegi": {
    along: ["bagrati-cathedral", "ananur-castle", "panorama-of-gudauri"],
    there: ["trinity-of-gerget", "stefansminda", "gveleti-waterfall"],
  },
  "kutaisi-airport-to-borjomi": { along: ["bagrati-cathedral"] },
  "tbilisi-airport-to-tbilisi": { there: ["old-city-of-tbilisi", "narikala-castle", "bridge-of-peace"] },
  "tbilisi-airport-to-batumi": {
    along: ["mtskheta", "uplistsikhe", "bagrati-cathedral"],
    there: ["batumi-boulevard", "ali-and-nino-batumi", "batumi-botanical-garden"],
  },
  "tbilisi-airport-to-gudauri": {
    along: ["monastery-of-the-cross", "zhinvali-reservoir", "ananur-castle"],
    there: ["panorama-of-gudauri"],
  },
  "tbilisi-airport-to-kazbegi": {
    along: ["svetitskhovli-cathedral", "ananur-castle", "panorama-of-gudauri"],
    there: ["trinity-of-gerget", "darial-monastery", "gveleti-waterfall"],
  },
  "tbilisi-airport-to-bakuriani": { along: ["mtskheta", "uplistsikhe", "gori-castle"] },
  "tbilisi-to-gudauri": { along: ["mtskheta", "zhinvali-reservoir", "ananur-castle"], there: ["panorama-of-gudauri"] },
  "tbilisi-to-kazbegi": {
    along: ["zhinvali-reservoir", "ananur-castle", "panorama-of-gudauri"],
    there: ["trinity-of-gerget", "stefansminda", "gveleti-waterfall"],
  },
  "tbilisi-to-sighnaghi": { there: ["sighnaghi", "bodbi-monastery"] },
  "tbilisi-to-borjomi": { along: ["svetitskhovli-cathedral", "gori-castle", "uplistsikhe"] },
  "tbilisi-to-bakuriani": { along: ["monastery-of-the-cross", "uplistsikhe", "gori-castle"] },
  "tbilisi-to-kutaisi": {
    along: ["mtskheta", "gori-castle", "uplistsikhe"],
    there: ["bagrati-cathedral", "white-bridge", "kolkheti-fountain"],
  },
  "tbilisi-to-telavi": { there: ["tsinandli-manor"] },
  "tbilisi-to-mestia": { along: ["mtskheta", "uplistsikhe", "bagrati-cathedral"] },
};

// The blog guide about a destination.
const GUIDE_BY_DESTINATION = {
  batumi_city: "how-to-get-to-batumi",
  kutaisi_city: "kutaisi-tskaltubo-day-trip",
  kobuleti: "guria-coast-gomis-mta",
  shekvetili: "guria-coast-gomis-mta",
  sarpi: "gonio-kvariati-sarpi-coast",
};

export const isAirport = (locationId) => locationId.endsWith("_airport");

/**
 * The route's own facts: { fromAirport, toAirport, along, there, guide }.
 * `places` is the site's list; `slugOf` gives a place's slug.
 */
export function routeTrip(route, places, slugOf) {
  const bySlug = new Map((places || []).map((place) => [slugOf(place), place]));
  const known = (slugs = []) => slugs.map((slug) => bySlug.get(slug)).filter(Boolean);
  const { along, there } = ROUTE_PLACES[route.slug] || {};
  return {
    fromAirport: isAirport(route.from),
    toAirport: isAirport(route.to),
    along: known(along),
    there: known(there),
    guide: GUIDE_BY_DESTINATION[route.to] || null,
  };
}

// Shorter drives have nowhere to stop.
const STOPS_FROM_KM = 20;

/** The questions that depend on the route; `names`: the places along it. */
export function tripFaqs(copy, a, quote, trip, names) {
  return [
    trip.fromAirport ? copy.meetAirport(a) : copy.meetAddress(a),
    ...(trip.toAirport ? [copy.flight(a, quote)] : []),
    ...(quote.km >= STOPS_FROM_KM ? [copy.stops(names)] : []),
    copy.cancel,
  ];
}

const COPY = {
  en: {
    included: (trip) => [
      trip.fromAirport
        ? "The driver meets you in the arrivals hall with your name on a sign and helps with the luggage."
        : "Pickup at any address: hotel, apartment or train station.",
      "The price covers the car, the driver, parking, drinking water and Wi-Fi. No meter, no per-person fees.",
      "The child seat is free: just tell us the child's age when you book.",
      "Send a free booking request; we confirm it by WhatsApp or phone.",
      "No prepayment: pay on the day, in cash to the driver or by bank transfer.",
    ],
    meetAirport: (a) => ({
      q: `Where will the driver meet me at ${a}?`,
      a: "In the arrivals hall, with your name on a sign. We follow your flight: 45 minutes of waiting from the actual landing are free, even if the plane is late.",
    }),
    meetAddress: (a) => ({
      q: `Where in ${a} does the driver pick me up?`,
      a: "At your door: a hotel, an apartment or the station. The driver waits 15 minutes free of charge. An address outside the city can cost extra, and we tell you the amount before the trip.",
    }),
    flight: (a, q) => ({
      q: `When should I leave ${a} to catch my flight?`,
      a: `The drive takes about ${q.duration}. Add the time your airline asks you to be at the airport and a reserve for traffic. Write the flight time in your booking, and we will agree on the pickup time with you.`,
    }),
    stops: (names) => ({
      q: "Can we stop on the way?",
      a: `Yes. ${names ? `Close to this road: ${names}. ` : ""}Short stops are free, an extra stop costs ₾25, and we tell you the price of a longer detour in advance.`,
    }),
    cancel: {
      q: "Can I cancel the transfer?",
      a: "Yes. Cancelling is free until 12 hours before pickup; later it costs 30% of the price.",
    },
    alongTitle: "Places near this road",
    alongDesc: "Would you like to stop somewhere? Short stops are free, an extra stop costs ₾25. Tell us when you book.",
    thereTitle: (b) => `What to see: ${b}`,
    open: "Details",
    guide: "Read also:",
  },
  ka: {
    included: (trip) => [
      trip.fromAirport
        ? "მძღოლი ჩამოსვლის დარბაზში სახელიანი აბრით დაგხვდებათ და ბარგს წამოგიღებთ."
        : "აგიყვანთ ნებისმიერი მისამართიდან: სასტუმრო, აპარტამენტი თუ რკინიგზის სადგური.",
      "ფასში შედის მანქანა, მძღოლი, პარკინგი, სასმელი წყალი და Wi-Fi. მრიცხველი და თითო ადამიანის საფასური არ არის.",
      "ბავშვის სავარძელი უფასოა, უბრალოდ ჯავშნისას გვითხარით ბავშვის ასაკი.",
      "გამოგზავნეთ უფასო მოთხოვნა; დაგიდასტურებთ WhatsApp-ით ან ტელეფონით.",
      "წინასწარი გადახდა არ არის: იხდით მგზავრობის დღეს, მძღოლთან ნაღდი ფულით ან საბანკო გადარიცხვით.",
    ],
    meetAirport: () => ({
      q: "სად დამხვდება მძღოლი აეროპორტში?",
      a: "ჩამოსვლის დარბაზში, სახელიანი აბრით. ფრენას თვალს ვადევნებთ: რეალური დაფრენიდან 45 წუთი ლოდინი უფასოა, თუნდაც რეისმა დააგვიანოს.",
    }),
    meetAddress: () => ({
      q: "საიდან ამიყვანს მძღოლი?",
      a: "თქვენი მისამართიდან: სასტუმროდან, აპარტამენტიდან ან სადგურიდან. მძღოლი უფასოდ 15 წუთს გელოდებათ. ქალაქგარეთ მისამართი შეიძლება დამატებით ღირდეს, თანხას მგზავრობამდე გეტყვით.",
    }),
    flight: (a, q) => ({
      q: "როდის გავიდე, რომ ფრენას მივუსწრო?",
      a: `გზას დაახლოებით ${q.duration} სჭირდება. დაუმატეთ დრო, რომლითაც ადრე ავიაკომპანია აეროპორტში მისვლას ითხოვს, და მარაგი საცობისთვის. ჯავშანში მიუთითეთ ფრენის დრო და აყვანის საათს ერთად შევათანხმებთ.`,
    }),
    stops: (names) => ({
      q: "შეიძლება გზაში გაჩერება?",
      a: `დიახ. ${names ? `ამ გზის სიახლოვესაა: ${names}. ` : ""}მოკლე გაჩერებები უფასოა, დამატებითი გაჩერება 25 ₾ ღირს, გზიდან გადახვევის ფასს კი წინასწარ გეტყვით.`,
    }),
    cancel: {
      q: "შეიძლება ტრანსფერის გაუქმება?",
      a: "დიახ. გაუქმება უფასოა აყვანამდე 12 საათით ადრე; უფრო გვიან გაუქმება ფასის 30% ღირს.",
    },
    alongTitle: "ადგილები ამ გზის სიახლოვეს",
    alongDesc: "გსურთ სადმე გაჩერება? მოკლე გაჩერებები უფასოა, დამატებითი გაჩერება 25 ₾ ღირს. ჯავშნისას გვითხარით.",
    thereTitle: (b) => `რა ვნახოთ: ${b}`,
    open: "დეტალები",
    guide: "წაიკითხეთ ასევე:",
  },
  ru: {
    included: (trip) => [
      trip.fromAirport
        ? "Водитель встретит вас в зале прилёта с табличкой с вашим именем и поможет с багажом."
        : "Заберём с любого адреса: отель, апартаменты или вокзал.",
      "В цену входят машина, водитель, парковка, питьевая вода и Wi-Fi. Без счётчика и доплат за человека.",
      "Детское кресло бесплатно, просто укажите возраст ребёнка при бронировании.",
      "Отправьте бесплатную заявку; мы подтвердим её в WhatsApp или по телефону.",
      "Предоплаты нет: оплата в день поездки, наличными водителю или банковским переводом.",
    ],
    meetAirport: () => ({
      q: "Где в аэропорту меня встретит водитель?",
      a: "В зале прилёта, с табличкой с вашим именем. Мы следим за рейсом: 45 минут ожидания после фактической посадки бесплатны, даже если самолёт опоздал.",
    }),
    meetAddress: () => ({
      q: "Откуда меня заберёт водитель?",
      a: "С вашего адреса: от отеля, апартаментов или вокзала. Водитель бесплатно ждёт 15 минут. Адрес за городом может стоить дороже, сумму мы назовём до поездки.",
    }),
    flight: (a, q) => ({
      q: "Во сколько выезжать, чтобы успеть на рейс?",
      a: `Дорога занимает около ${q.duration}. Прибавьте время, за которое авиакомпания просит быть в аэропорту, и запас на пробки. Укажите время вылета в заявке, и мы вместе согласуем время подачи.`,
    }),
    stops: (names) => ({
      q: "Можно ли остановиться по дороге?",
      a: `Да. ${names ? `Рядом с этой дорогой: ${names}. ` : ""}Короткие остановки бесплатны, дополнительная остановка — 25 ₾, а цену большого крюка мы назовём заранее.`,
    }),
    cancel: {
      q: "Можно ли отменить трансфер?",
      a: "Да. Отмена бесплатна не позднее чем за 12 часов до подачи; позже она стоит 30% цены.",
    },
    alongTitle: "Места рядом с этой дорогой",
    alongDesc: "Хотите где-нибудь остановиться? Короткие остановки бесплатны, дополнительная — 25 ₾. Скажите при бронировании.",
    thereTitle: (b) => `Что посмотреть: ${b}`,
    open: "Подробнее",
    guide: "Читайте также:",
  },
  tr: {
    included: (trip) => [
      trip.fromAirport
        ? "Şoför sizi gelen yolcu salonunda adınızın yazılı olduğu tabelayla karşılar ve bagajınıza yardım eder."
        : "Her adresten alış: otel, daire veya tren istasyonu.",
      "Fiyata araç, şoför, otopark, içme suyu ve Wi-Fi dahildir. Taksimetre ve kişi başı ücret yoktur.",
      "Çocuk koltuğu ücretsizdir; rezervasyonda çocuğun yaşını belirtmeniz yeterli.",
      "Ücretsiz rezervasyon talebi gönderin; WhatsApp veya telefonla onaylarız.",
      "Ön ödeme yok: ödeme yolculuk günü şoföre nakit veya banka havalesiyle yapılır.",
    ],
    meetAirport: () => ({
      q: "Şoför beni havalimanında nerede karşılar?",
      a: "Gelen yolcu salonunda, adınızın yazılı olduğu tabelayla. Uçuşunuzu takip ediyoruz: uçak gecikse bile gerçek inişten sonra 45 dakika bekleme ücretsizdir.",
    }),
    meetAddress: () => ({
      q: "Şoför beni nereden alır?",
      a: "Adresinizden: otel, daire veya istasyon. Şoför 15 dakika ücretsiz bekler. Şehir dışındaki bir adres ek ücretli olabilir; tutarı yolculuktan önce bildiririz.",
    }),
    flight: (a, q) => ({
      q: "Uçağıma yetişmek için ne zaman yola çıkmalıyım?",
      a: `Yol yaklaşık ${q.duration} sürer. Buna havayolunuzun havalimanında olmanızı istediği süreyi ve trafik payını ekleyin. Uçuş saatini rezervasyona yazın, alış saatini birlikte kararlaştıralım.`,
    }),
    stops: (names) => ({
      q: "Yolda mola verebilir miyiz?",
      a: `Evet. ${names ? `Bu yola yakın yerler: ${names}. ` : ""}Kısa molalar ücretsizdir, ek durak 25 ₾'dir; daha uzun bir sapmanın fiyatını önceden bildiririz.`,
    }),
    cancel: {
      q: "Transferi iptal edebilir miyim?",
      a: "Evet. Alıştan 12 saat öncesine kadar iptal ücretsizdir; daha geç iptal, ücretin %30'udur.",
    },
    alongTitle: "Bu yola yakın yerler",
    alongDesc: "Bir yerde durmak ister misiniz? Kısa molalar ücretsizdir, ek durak 25 ₾'dir. Rezervasyonda belirtin.",
    thereTitle: (b) => `Görülecek yerler: ${b}`,
    open: "Ayrıntılar",
    guide: "Ayrıca okuyun:",
  },
  ar: {
    included: (trip) => [
      trip.fromAirport
        ? "يستقبلكم السائق في صالة الوصول بلافتة تحمل اسمكم ويساعدكم في الأمتعة."
        : "الاستلام من أي عنوان: فندق أو شقة أو محطة قطار.",
      "يشمل السعر السيارة والسائق ومواقف السيارات ومياه الشرب والواي فاي، بلا عداد ولا رسوم لكل شخص.",
      "مقعد الأطفال مجاني، فقط اذكروا عمر الطفل عند الحجز.",
      "أرسلوا طلب حجز مجانياً؛ نؤكده عبر واتساب أو الهاتف.",
      "لا دفع مسبق: تدفعون يوم الرحلة نقداً للسائق أو بتحويل بنكي.",
    ],
    meetAirport: () => ({
      q: "أين يستقبلني السائق في المطار؟",
      a: "في صالة الوصول، بلافتة تحمل اسمكم. نتابع رحلتكم: الانتظار مجاني لمدة 45 دقيقة من وقت الهبوط الفعلي، حتى لو تأخرت الطائرة.",
    }),
    meetAddress: () => ({
      q: "من أين يأخذني السائق؟",
      a: "من عنوانكم: فندق أو شقة أو محطة. ينتظر السائق 15 دقيقة مجاناً. قد يكلف العنوان خارج المدينة مبلغاً إضافياً نخبركم به قبل الرحلة.",
    }),
    flight: (a, q) => ({
      q: "متى أنطلق لألحق برحلتي الجوية؟",
      a: `يستغرق الطريق نحو ${q.duration}. أضيفوا الوقت الذي تطلب شركة الطيران الحضور قبله إلى المطار واحتياطاً للازدحام. اكتبوا موعد الرحلة في الحجز وسنتفق معكم على وقت الاستلام.`,
    }),
    stops: (names) => ({
      q: "هل يمكن التوقف في الطريق؟",
      a: `نعم. ${names ? `بالقرب من هذا الطريق: ${names}. ` : ""}التوقفات القصيرة مجانية، والتوقف الإضافي بـ 25 ₾، ونخبركم مسبقاً بسعر أي انعطاف أطول.`,
    }),
    cancel: {
      q: "هل يمكن إلغاء التوصيل؟",
      a: "نعم. الإلغاء مجاني حتى 12 ساعة قبل موعد الاستلام، وبعد ذلك يكلف 30% من السعر.",
    },
    alongTitle: "أماكن قريبة من هذا الطريق",
    alongDesc: "هل ترغبون في التوقف في مكان ما؟ التوقفات القصيرة مجانية، والتوقف الإضافي بـ 25 ₾. أخبرونا عند الحجز.",
    thereTitle: (b) => `ماذا تزورون: ${b}`,
    open: "التفاصيل",
    guide: "اقرأ أيضاً:",
  },
};

export function tripCopy(lang) {
  return COPY[lang] || COPY.en;
}
