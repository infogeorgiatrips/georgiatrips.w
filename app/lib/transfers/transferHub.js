/**
 * Copy of the transfers page (/<locale>/transfers): title, price tables by
 * starting point, questions and answers. Prices, distances and times are not
 * written here: they come from the live price table. The service facts
 * (waiting, payment, cancellation…) are the owner's rules in priceList.js.
 */

import { DESTINATION_NOTES, ROUTE_PAGES, getRoutePage, quoteRoutePage, routeLabel } from "./routePages";

// The tables, busiest international airport first. `note`: the place whose
// one-line description introduces the table.
const GROUPS = [
  { key: "tbs", from: ["tbilisi_airport"], note: "tbilisi_airport" },
  { key: "kut", from: ["kutaisi_airport"], note: "kutaisi_airport" },
  { key: "bus", from: ["batumi_airport", "batumi_city"], note: "batumi_airport", link: "/batumi-airport-transfer" },
  { key: "tbilisi", from: ["tbilisi_city"], note: null },
];

export function routeGroups(lang) {
  return GROUPS.map((group) => ({
    ...group,
    title: hubCopy(lang).groups[group.key],
    note: group.note ? DESTINATION_NOTES[group.note]?.[lang] || DESTINATION_NOTES[group.note]?.en : null,
    routes: ROUTE_PAGES.filter((r) => group.from.includes(r.from))
      .map((route) => ({ route, quote: quoteRoutePage(route, lang) }))
      .filter((row) => row.quote),
  })).filter((group) => group.routes.length > 0);
}

// Routes quoted in the "how much" answer.
const EXAMPLES = ["batumi-airport-to-batumi", "tbilisi-airport-to-gudauri", "kutaisi-airport-to-batumi", "tbilisi-airport-to-batumi"];

/** "Tbilisi Airport (TBS) → Gudauri ₾250, …" with this season's sedan prices. */
export function exampleFares(lang) {
  return EXAMPLES.map(getRoutePage)
    .map((route) => ({ route, fare: quoteRoutePage(route, lang)?.fares.sedan }))
    .filter((x) => x.fare != null)
    .map((x) => `${routeLabel(x.route, lang)} ₾${x.fare}`)
    .join(lang === "ar" ? "، " : ", ");
}

const COPY = {
  en: {
    metaTitle: "Georgia Transfers: Tbilisi, Batumi & Kutaisi Airport | GeorgiaTrips",
    metaDescription: (min) =>
      `Private transfers in Georgia (Caucasus) from Tbilisi, Kutaisi and Batumi airports to Gudauri, Kazbegi, Mestia and any city. Fixed price per car from ₾${min}, pay on the day.`,
    home: "Home",
    crumb: "Transfers",
    routesTitle: "Transfer prices by route",
    routesDesc: "Price for the whole car with a driver, one way. The way back costs the same. Open a route for its details, or enter any other address in the calculator above.",
    groups: {
      tbs: "Transfers from Tbilisi Airport (TBS)",
      kut: "Transfers from Kutaisi Airport (KUT)",
      bus: "Transfers from Batumi and Batumi Airport (BUS)",
      tbilisi: "Transfers from Tbilisi city",
    },
    routeHeader: "Route",
    vehicles: { sedan: "Sedan", minivan: "Minivan", jeep: "4×4", sprinter: "Sprinter" },
    linkLabel: "All prices from Batumi Airport",
    faqTitle: "Questions about transfers in Georgia",
    faqs: (examples) => [
      { q: "How much does a private transfer in Georgia cost?", a: `The price is per car, not per person, and depends on the route, the vehicle and the season. A sedan for up to 3 passengers this season: ${examples}. Every route is in the tables above.` },
      { q: "Which airport is best for my trip: Tbilisi, Kutaisi or Batumi?", a: "Tbilisi (TBS) is the closest to the capital, Kakheti, Gudauri and Kazbegi. Kutaisi (KUT) receives most low-cost flights and suits Svaneti, Batumi and Borjomi. Batumi (BUS) is about 15 minutes from the Black Sea resort itself. We meet flights at all three." },
      { q: "What is included in the price?", a: "The car, a professional driver, parking, drinking water and Wi-Fi. Short stops on the way are free; an extra stop costs ₾25. Child seats are free, just tell us when booking." },
      { q: "What if my flight is late?", a: "We follow the flight, and 45 minutes of waiting from the actual landing are free. At any other address the driver waits 15 minutes free of charge." },
      { q: "Do I have to pay in advance?", a: "No. There is no prepayment: you pay the driver in cash or by bank transfer on the day. Cancelling less than 12 hours before pickup costs 30% of the price." },
      { q: "How early should I book?", a: "At least 2 hours before pickup, and at least a day ahead in high season. Booking is a free request that we confirm by WhatsApp or phone." },
      { q: "Can I bring skis or a lot of luggage?", a: "Yes. Skis, snowboards, bikes, wheelchairs and pets are welcome for an extra fee that we confirm before the trip. For more luggage choose a minivan or a Sprinter." },
      { q: "My destination is not in the list. Can you take me there?", a: "Most likely. Enter the hotel, village or address in the calculator: it shows an approximate price, and our team confirms the final one. We also drive to the Sarpi border with Turkey." },
    ],
  },
  ka: {
    metaTitle: "ტრანსფერი საქართველოში: აეროპორტი და ქალაქები | GeorgiaTrips",
    metaDescription: (min) =>
      `ტრანსფერი თბილისის, ქუთაისისა და ბათუმის აეროპორტებიდან გუდაურში, ყაზბეგში, მესტიაში და ნებისმიერ ქალაქში. ფიქსირებული ფასი მანქანაზე ₾${min}-დან, გადახდა მგზავრობის დღეს.`,
    home: "მთავარი",
    crumb: "ტრანსფერები",
    routesTitle: "ტრანსფერის ფასები მარშრუტების მიხედვით",
    routesDesc: "ფასი მთელ მანქანაზეა მძღოლთან ერთად, ერთი მიმართულებით. უკან გზა იგივე ღირს. დეტალებისთვის გახსენით მარშრუტი, სხვა მისამართი კი ზემოთ, კალკულატორში ჩაწერეთ.",
    groups: {
      tbs: "ტრანსფერი თბილისის აეროპორტიდან (TBS)",
      kut: "ტრანსფერი ქუთაისის აეროპორტიდან (KUT)",
      bus: "ტრანსფერი ბათუმიდან და ბათუმის აეროპორტიდან (BUS)",
      tbilisi: "ტრანსფერი თბილისიდან",
    },
    routeHeader: "მარშრუტი",
    vehicles: { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი 4×4", sprinter: "სპრინტერი" },
    linkLabel: "ყველა ფასი ბათუმის აეროპორტიდან",
    faqTitle: "კითხვები ტრანსფერებზე",
    faqs: (examples) => [
      { q: "რა ღირს ტრანსფერი საქართველოში?", a: `ფასი მანქანაზეა და არა ადამიანზე; დამოკიდებულია მარშრუტზე, მანქანასა და სეზონზე. სედანი 3 მგზავრამდე ამ სეზონში: ${examples}. ყველა მარშრუტი ზემოთ, ცხრილებშია.` },
      { q: "რომელი აეროპორტი ჯობია: თბილისი, ქუთაისი თუ ბათუმი?", a: "თბილისი (TBS) ყველაზე ახლოსაა დედაქალაქთან, კახეთთან, გუდაურთან და ყაზბეგთან. ქუთაისში (KUT) დაბალბიუჯეტიანი რეისების უმეტესობა ჯდება; იქიდან მოსახერხებელია სვანეთი, ბათუმი და ბორჯომი. ბათუმის აეროპორტი (BUS) ქალაქიდან დაახლოებით 15 წუთშია. სამივე აეროპორტში გხვდებით." },
      { q: "რა შედის ფასში?", a: "მანქანა, პროფესიონალი მძღოლი, პარკინგი, სასმელი წყალი და Wi-Fi. გზად მოკლე გაჩერებები უფასოა, დამატებითი გაჩერება 25 ₾ ღირს. ბავშვის სავარძელი უფასოა, უბრალოდ ჯავშნისას გვითხარით." },
      { q: "რა ხდება, თუ რეისი დააგვიანებს?", a: "ფრენას თვალს ვადევნებთ და რეალური დაფრენიდან 45 წუთი ლოდინი უფასოა. სხვა მისამართზე მძღოლი უფასოდ 15 წუთს გელოდებათ." },
      { q: "წინასწარ უნდა გადავიხადო?", a: "არა, წინასწარი გადახდა არ არის: იხდით მგზავრობის დღეს, მძღოლთან ნაღდი ფულით ან საბანკო გადარიცხვით. აყვანამდე 12 საათზე ნაკლებით ადრე გაუქმება ფასის 30% ღირს." },
      { q: "რამდენი ხნით ადრე დავჯავშნო?", a: "აყვანამდე მინიმუმ 2 საათით ადრე, მაღალ სეზონში კი ერთი დღით ადრე მაინც. ჯავშანი უფასო მოთხოვნაა, რომელსაც WhatsApp-ით ან ტელეფონით ვადასტურებთ." },
      { q: "შემიძლია თხილამურების ან ბევრი ბარგის წამოღება?", a: "დიახ. თხილამურები, სნოუბორდი, ველოსიპედი, ეტლი და შინაური ცხოველი დამატებით საფასურად მიგვყავს, რომელსაც მგზავრობამდე გიდასტურებთ. თუ ბარგი ბევრია, აირჩიეთ მინივენი ან სპრინტერი." },
      { q: "ჩემი მიმართულება სიაში არ არის. წამიყვანთ?", a: "დიდი ალბათობით, კი. ჩაწერეთ სასტუმრო, სოფელი ან მისამართი კალკულატორში: ნახავთ სავარაუდო ფასს, საბოლოოს კი გუნდი დაგიდასტურებთ. მიგიყვანთ სარფის საზღვრამდეც." },
    ],
  },
  ru: {
    metaTitle: "Трансфер по Грузии: Тбилиси, Батуми, Кутаиси | GeorgiaTrips",
    metaDescription: (min) =>
      `Трансфер из аэропортов Тбилиси, Кутаиси и Батуми в Гудаури, Казбеги, Местию и любой город Грузии. Фиксированная цена за машину от ₾${min}, оплата в день поездки.`,
    home: "Главная",
    crumb: "Трансферы",
    routesTitle: "Цены на трансфер по маршрутам",
    routesDesc: "Цена за всю машину с водителем в одну сторону. Обратно — столько же. Откройте маршрут, чтобы узнать подробности, или введите любой другой адрес в калькуляторе выше.",
    groups: {
      tbs: "Трансфер из аэропорта Тбилиси (TBS)",
      kut: "Трансфер из аэропорта Кутаиси (KUT)",
      bus: "Трансфер из Батуми и аэропорта Батуми (BUS)",
      tbilisi: "Трансфер из Тбилиси",
    },
    routeHeader: "Маршрут",
    vehicles: { sedan: "Седан", minivan: "Минивэн", jeep: "Джип 4×4", sprinter: "Sprinter" },
    linkLabel: "Все цены из аэропорта Батуми",
    faqTitle: "Вопросы о трансферах в Грузии",
    faqs: (examples) => [
      { q: "Сколько стоит трансфер в Грузии?", a: `Цена указана за машину, а не за человека, и зависит от маршрута, автомобиля и сезона. Седан до 3 пассажиров в этом сезоне: ${examples}. Все маршруты — в таблицах выше.` },
      { q: "Какой аэропорт выбрать: Тбилиси, Кутаиси или Батуми?", a: "Тбилиси (TBS) ближе всего к столице, Кахетии, Гудаури и Казбеги. В Кутаиси (KUT) прилетает большинство лоукостеров, оттуда удобно ехать в Сванетию, Батуми и Боржоми. Аэропорт Батуми (BUS) — примерно в 15 минутах от города у моря. Встречаем рейсы во всех трёх." },
      { q: "Что входит в цену?", a: "Машина, профессиональный водитель, парковка, питьевая вода и Wi-Fi. Короткие остановки по пути бесплатны, дополнительная остановка — 25 ₾. Детское кресло бесплатно, просто предупредите при бронировании." },
      { q: "Что будет, если рейс задержится?", a: "Мы следим за рейсом, и 45 минут ожидания после фактической посадки бесплатны. По любому другому адресу водитель бесплатно ждёт 15 минут." },
      { q: "Нужна ли предоплата?", a: "Нет. Оплата в день поездки: наличными водителю или банковским переводом. Отмена менее чем за 12 часов до подачи — 30% стоимости." },
      { q: "За сколько времени бронировать?", a: "Не позднее чем за 2 часа до подачи, а в высокий сезон — хотя бы за день. Заявка бесплатная, мы подтверждаем её в WhatsApp или по телефону." },
      { q: "Можно ли везти лыжи или много багажа?", a: "Да. Лыжи, сноуборд, велосипед, инвалидную коляску и питомцев берём за доплату, которую подтверждаем до поездки. Если багажа много, выберите минивэн или Sprinter." },
      { q: "Моего направления нет в списке. Отвезёте?", a: "Скорее всего, да. Введите отель, село или адрес в калькуляторе: он покажет примерную цену, а команда подтвердит окончательную. Довозим и до границы с Турцией в Сарпи." },
    ],
  },
  tr: {
    metaTitle: "Gürcistan Transfer: Tiflis, Batum, Kutaisi Havalimanı | GeorgiaTrips",
    metaDescription: (min) =>
      `Tiflis, Kutaisi ve Batum havalimanlarından Gudauri, Kazbegi, Mestia ve tüm şehirlere şoförlü özel transfer. Araç başı sabit fiyat ₾${min}'den başlar, ödeme yolculuk günü.`,
    home: "Ana Sayfa",
    crumb: "Transferler",
    routesTitle: "Rotalara göre transfer fiyatları",
    routesDesc: "Fiyat, şoför dahil tüm araç için ve tek yöndür. Dönüş aynı fiyattır. Ayrıntılar için rotayı açın veya başka bir adresi yukarıdaki hesaplayıcıya yazın.",
    groups: {
      tbs: "Tiflis Havalimanı (TBS) transferleri",
      kut: "Kutaisi Havalimanı (KUT) transferleri",
      bus: "Batum ve Batum Havalimanı (BUS) transferleri",
      tbilisi: "Tiflis şehrinden transferler",
    },
    routeHeader: "Rota",
    vehicles: { sedan: "Sedan", minivan: "Minivan", jeep: "4×4", sprinter: "Sprinter" },
    linkLabel: "Batum Havalimanı'ndan tüm fiyatlar",
    faqTitle: "Gürcistan transferleri hakkında sorular",
    faqs: (examples) => [
      { q: "Gürcistan'da özel transfer ne kadar?", a: `Fiyat kişi başı değil araç başıdır; rotaya, araca ve sezona göre değişir. Bu sezon 3 yolcuya kadar sedan: ${examples}. Tüm rotalar yukarıdaki tablolarda.` },
      { q: "Hangi havalimanı daha uygun: Tiflis, Kutaisi veya Batum?", a: "Tiflis (TBS) başkente, Kaheti'ye, Gudauri'ye ve Kazbegi'ye en yakın olanıdır. Düşük maliyetli uçuşların çoğu Kutaisi'ye (KUT) iner; Svaneti, Batum ve Borjomi için uygundur. Batum Havalimanı (BUS) şehre yaklaşık 15 dakikadır. Üçünde de karşılama yapıyoruz." },
      { q: "Fiyata neler dahil?", a: "Araç, profesyonel şoför, otopark, içme suyu ve Wi-Fi. Yoldaki kısa molalar ücretsizdir, ek durak 25 ₾'dir. Çocuk koltuğu ücretsizdir, rezervasyonda belirtmeniz yeterli." },
      { q: "Uçağım rötar yaparsa ne olur?", a: "Uçuşu takip ediyoruz; gerçek inişten sonra 45 dakika bekleme ücretsizdir. Diğer adreslerde şoför 15 dakika ücretsiz bekler." },
      { q: "Ön ödeme gerekiyor mu?", a: "Hayır. Ödeme yolculuk günü şoföre nakit veya banka havalesiyle yapılır. Alıştan 12 saatten az süre kala iptal, ücretin %30'udur." },
      { q: "Ne kadar önceden rezervasyon yapmalıyım?", a: "Alıştan en az 2 saat, yüksek sezonda en az bir gün önce. Rezervasyon ücretsiz bir taleptir; WhatsApp veya telefonla onaylarız." },
      { q: "Kayak takımı veya çok bagaj getirebilir miyim?", a: "Evet. Kayak, snowboard, bisiklet, tekerlekli sandalye ve evcil hayvanlar, yolculuktan önce onayladığımız ek bir ücretle kabul edilir. Bagajınız çoksa minivan veya Sprinter seçin." },
      { q: "Gideceğim yer listede yok. Götürür müsünüz?", a: "Büyük olasılıkla evet. Oteli, köyü veya adresi hesaplayıcıya yazın: yaklaşık fiyatı gösterir, kesin fiyatı ekibimiz onaylar. Sarp sınır kapısına da gidiyoruz." },
    ],
  },
  ar: {
    metaTitle: "توصيل في جورجيا: مطار تبليسي وباتومي وكوتايسي | GeorgiaTrips",
    metaDescription: (min) =>
      `توصيل خاص مع سائق من مطارات تبليسي وكوتايسي وباتومي إلى غوداوري وكازبيغي وميستيا وأي مدينة في جورجيا. سعر ثابت للسيارة من ₾${min} والدفع يوم الرحلة.`,
    home: "الرئيسية",
    crumb: "خدمات التوصيل",
    routesTitle: "أسعار التوصيل حسب المسار",
    routesDesc: "السعر للسيارة كاملة مع السائق وباتجاه واحد، والعودة بالسعر نفسه. افتح المسار لمعرفة التفاصيل، أو اكتب أي عنوان آخر في الحاسبة أعلاه.",
    groups: {
      tbs: "توصيل من مطار تبليسي (TBS)",
      kut: "توصيل من مطار كوتايسي (KUT)",
      bus: "توصيل من باتومي ومطار باتومي (BUS)",
      tbilisi: "توصيل من مدينة تبليسي",
    },
    routeHeader: "المسار",
    vehicles: { sedan: "سيدان", minivan: "ميني فان", jeep: "دفع رباعي", sprinter: "سبرينتر" },
    linkLabel: "كل الأسعار من مطار باتومي",
    faqTitle: "أسئلة حول التوصيل في جورجيا",
    faqs: (examples) => [
      { q: "كم يكلف التوصيل الخاص مع سائق في جورجيا؟", a: `السعر للسيارة وليس للشخص، ويعتمد على المسار ونوع السيارة والموسم. سيدان حتى 3 ركاب في هذا الموسم: ${examples}. جميع المسارات في الجداول أعلاه.` },
      { q: "أي مطار أفضل لرحلتي: تبليسي أم كوتايسي أم باتومي؟", a: "مطار تبليسي (TBS) هو الأقرب إلى العاصمة وكاخيتي وغوداوري وكازبيغي. ويستقبل مطار كوتايسي (KUT) معظم الرحلات منخفضة التكلفة ويناسب سفانيتي وباتومي وبورجومي. أما مطار باتومي (BUS) فيبعد نحو 15 دقيقة عن المدينة الساحلية. نستقبل المسافرين في المطارات الثلاثة." },
      { q: "ماذا يشمل السعر؟", a: "السيارة وسائقاً محترفاً ومواقف السيارات ومياه الشرب والواي فاي. التوقفات القصيرة في الطريق مجانية، والتوقف الإضافي بـ 25 ₾. مقعد الأطفال مجاني، فقط أخبرنا عند الحجز." },
      { q: "ماذا لو تأخرت طائرتي؟", a: "نتابع الرحلة، والانتظار مجاني لمدة 45 دقيقة من وقت الهبوط الفعلي. وفي أي عنوان آخر ينتظر السائق 15 دقيقة مجاناً." },
      { q: "هل يجب الدفع مسبقاً؟", a: "لا. تدفع يوم الرحلة نقداً للسائق أو بتحويل بنكي. الإلغاء قبل أقل من 12 ساعة من موعد الاستلام يكلف 30% من السعر." },
      { q: "متى يجب أن أحجز؟", a: "قبل ساعتين على الأقل من موعد الاستلام، وقبل يوم على الأقل في موسم الذروة. الحجز طلب مجاني نؤكده عبر واتساب أو الهاتف." },
      { q: "هل يمكنني إحضار معدات التزلج أو أمتعة كثيرة؟", a: "نعم. نقبل معدات التزلج والدراجات والكراسي المتحركة والحيوانات الأليفة مقابل رسم إضافي نؤكده قبل الرحلة. وإذا كانت الأمتعة كثيرة فاختر ميني فان أو سبرينتر." },
      { q: "وجهتي ليست في القائمة. هل توصلونني إليها؟", a: "على الأرجح نعم. اكتب الفندق أو القرية أو العنوان في الحاسبة لتظهر لك تكلفة تقريبية، ثم يؤكد فريقنا السعر النهائي. ونوصلكم أيضاً إلى معبر سارپي على الحدود مع تركيا." },
    ],
  },
};

export function hubCopy(lang) {
  return COPY[lang] || COPY.en;
}
