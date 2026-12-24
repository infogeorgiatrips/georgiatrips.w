// The site's public tours, copied from georgiatrips.ge on 2026-12-24, for
// `next dev` without Firebase Admin credentials. A snapshot: later changes in
// the admin do not reach it, and the longer texts and most group dates are left
// out. Never loaded in production (publicReads.js).
import DEV_PLACES from "./devPlaces.json";
import DEV_POSTS from "./devPosts.json";

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const photo = (path) => `https://res.cloudinary.com/jqiguns8/image/upload/${path}`;
const text = (ka, en, ru, tr, ar) => ({ ka, en, ru, tr, ar });

const NOTE = text(
  "ლოკალური ნახვა: სრული აღწერა ბაზიდან მოდის.",
  "Local preview: the full text comes from the database.",
  "Локальный просмотр: полный текст берётся из базы.",
  "Yerel önizleme: tam metin veritabanından gelir.",
  "معاينة محلية: النص الكامل يأتي من قاعدة البيانات.",
);

const place = (id, title, img) => ({ id, slug: id, title, desc: NOTE, region: "აჭარა", img: photo(img), isPopular: true });

const batumi = place("batumi", text("ბათუმი", "Batumi", "Батуми", "Batum", "باتومي"), "v1790502092/georgia-trips/tours/lfsslnmus1elozjsiknj.webp");
const khulo = place("khulo", text("ხულო", "Khulo", "Хуло", "Hulo", "خولو"), "v1791036465/georgia-trips/tours/x2bh8xsgggsz4vhyrm3l.jpg");
const pass = place("goderdzi-pass", text("გოდერძის უღელტეხილი", "Goderdzi Pass", "Перевал Годердзи", "Goderdzi Geçidi", "ممر غوديردزي"), "v1791036480/georgia-trips/tours/ahxqbjoc8qz6fpbkiwkc.jpg");
const resort = place("goderdzi-ski-resort", text("გოდერძის სათხილამურო კურორტი", "Goderdzi Ski Resort", "Горнолыжный курорт Годердзи", "Goderdzi Kayak Merkezi", "منتجع غوديردزي للتزلج"), "v1791137486/georgia-trips/tours/orijokjlmw79uyqxjubw.jpg");
const places = [batumi, khulo, pass, resort];

const stops = (list) => list.map((p) => ({ placeId: p.id, title: p.title, desc: p.desc, img: p.img }));

const tour = (slug, title, img, { hours, group = 0, priv, regions = ["აჭარა"], ...extra }) => ({
  id: slug, slug, title, desc: NOTE, img: photo(img),
  duration: `${hours} საათი`, durationHours: hours, type: "oneday",
  destination: regions[0], destinations: regions, badge: "ახალი ტური",
  hasGroup: group > 0, hasPrivate: true, priceGroup: group, pricePrivate: priv, groupMax: 19,
  active: true, departureDates: [], itinerary: stops(places),
  ...extra,
});

const tours = [
  tour("from-batumi-goderdzi-pass-and-mountain-adjara-4x4-jeep-tour", text(
    "ბათუმიდან: გოდერძის თოვლის ტური — ზამთრის ჯიპ-ტური მთიან აჭარაში (4x4)",
    "From Batumi: Goderdzi Snow Tour — Winter 4x4 Jeep Day Trip to Mountain Adjara",
    "Из Батуми: снежный тур на Годердзи — зимний джип-тур в горную Аджарию (4x4)",
    "Batum'dan: Goderdzi Kar Turu — Dağlık Acara'ya Kış Jeep Turu (4x4)",
    "من باتومي: رحلة الثلج إلى غودردزي — جولة شتوية بسيارة جيب 4x4 في جبال أدجارا",
  ), "v1794222493/georgia-trips/tours/y6nwgysv2rrbb7de98vf.webp", {
    hours: 10, priv: 600, groupMax: 3, privateVehiclePrices: { jeep: 600 }, startTime: "10:00",
    badge: "პრემიუმ ტური", isHotOffer: true, itinerary: stops([batumi, khulo, pass, resort, batumi]),
  }),
  tour("makhuntseti-waterfall-and-queen-tamar-s-bridge", text(
    "მახუნცეთის ჩანჩქერი და თამარის ხიდი",
    "Makhuntseti Waterfall and Queen Tamar's Bridge",
    "Водопад Махунцети и мост царицы Тамары",
    "Makhuntseti Şelalesi ve Kraliçe Tamar Köprüsü",
    "شلال ماخونتسيتي وجسر الملكة تامار",
  ), "v1787165708/georgia-trips/tours/pjjlhnm402uvnryibahc.jpg", {
    hours: 7, group: 65, priv: 350, departureDates: [{ date: inDays(2), freeSeats: 12 }],
  }),
  tour("discover-the-secrets-of-mountainous-adjara", text(
    "აღმოაჩინე მთიანი აჭარის საიდუმლოებები",
    "Discover the secrets of mountainous Adjara",
    "Откройте для себя тайны горной Аджарии",
    "Dağlık Acara'nın sırlarını keşfedin",
    "اكتشف أسرار أدجارا الجبلية",
  ), "v1787166121/georgia-trips/tours/phlfq4mys3kcaez5y9ma.jpg", {
    hours: 10, group: 120, priv: 400, badge: "საუკეთესო არჩევანი", departureDates: [{ date: "2027-03-03", freeSeats: 19 }],
  }),
  tour("adjarian-rtveli-vineyard-grape-stomping-family-feast", text(
    "აჭარული რთველი: ვენახი, საწნახელი და ოჯახური სუფრა მახუნცეთის გზაზე",
    "Adjarian Rtveli: Vineyard, Grape Stomping and a Family Feast on the Makhuntseti Road",
    "Аджарский ртвели: виноградник, давильня и семейное застолье по дороге в Махунцети",
    "Acara Rtveli'si: Bağ, Üzüm Ezme ve Makhuntseti Yolunda Aile Sofrası",
    "رتفيلي أدجارا: الكرم وعصر العنب ومائدة عائلية على طريق ماخونتسيتي",
  ), "v1791053235/georgia-trips/tours/gawyydivk0cqnfqwy2id.jpg", { hours: 8, group: 180, priv: 980 }),
  tour("vardzia-rabati-khertvisi-over-the-goderdzi-pass", text(
    "ვარძია, რაბათი და ხერთვისი — დიდი მესხური მოგზაურობა გოდერძის გავლით",
    "Vardzia, Rabati and Khertvisi — A Grand Meskhetian Journey over the Goderdzi Pass",
    "Вардзия, Рабат и Хертвиси — большое путешествие по Месхети через перевал Годердзи",
    "Vardzia, Rabati ve Khertvisi — Goderdzi Geçidi Üzerinden Büyük Meskheti Yolculuğu",
    "فاردزيا ورباطي وخيرتفيسي — رحلة كبرى إلى مسخيتي عبر ممر غوديردزي",
  ), "v1791036514/georgia-trips/tours/qsouu2siv71hhotg6lw4.jpg", { hours: 18, group: 190, priv: 900, regions: ["სამცხე-ჯავახეთი", "აჭარა"] }),
  tour("family-day-on-the-coast-petra-shekvetili-dendropark-ureki", text(
    "ზღვისპირა ოჯახური ტური: პეტრას ციხე, შეკვეთილის დენდროპარკი და ურეკი",
    "Family Day on the Coast: Petra Fortress, Shekvetili Dendropark and Ureki",
    "Семейный день у моря: крепость Петра, дендропарк Шекветили и Уреки",
    "Sahilde Aile Günü: Petra Kalesi, Şekvetili Dendroparkı ve Ureki",
    "يوم عائلي على الساحل: قلعة بترا وحديقة شيكفيتيلي الشجرية وأوريكي",
  ), "v1787234978/georgia-trips/tours/gji3iykiszgdkwgruve2.jpg", { hours: 9, group: 80, priv: 400, regions: ["გურია", "აჭარა"] }),
  tour("gomis-mta-evening-above-the-sea-of-clouds", text(
    "გომის მთა: საღამო ღრუბლების ზღვის თავზე და მთის პიკნიკი",
    "Gomis Mta: An Evening Above the Sea of Clouds with a Mountain Picnic",
    "Гомис-Мта: вечер над морем облаков и пикник в горах",
    "Gomis Mta: Bulut Denizinin Üzerinde Bir Akşam ve Dağ Pikniği",
    "غوميس متا: أمسية فوق بحر الغيوم ونزهة جبلية",
  ), "v1791034830/georgia-trips/tours/qr8gj7fpohhb68c5ddue.jpg", { hours: 9, group: 135, priv: 820, regions: ["გურია"] }),
];

// The rest of the public places: names, regions and photos only.
const otherPlaces = DEV_PLACES.map((item) => ({ ...item, desc: NOTE }));

export const SAMPLES = { tours, places: [...places, ...otherPlaces], posts: DEV_POSTS };
