// Distances and driving times are the transfer calculator's. Public transport
// prices and times: public guides checked in December 2026; they change, so
// the text gives ranges and names the official ticket sites.
const article = {
  slug: "how-to-get-to-batumi",
  category: "batumi",
  published: "2026-12-22",
  places: [
    "TFqs3OOOCcqlIQ2MTu9C", // Batumi
    "jqrPML48VfxctubbhCWX", // Batumi Boulevard
    "mHRsJSPhfTRJWM6e7A8C", // Kutaisi
  ],
  tours: ["RuIYtZed5bXuswariUns", "w2pqbgjDRJGqh0xpeDso"],
  i18n: {
    en: {
      title: "How to Get to Batumi: Train, Bus, Plane or Private Transfer",
      metaTitle: "How to Get to Batumi from Tbilisi & Kutaisi Airport",
      description: "Getting to Batumi from Tbilisi, Kutaisi Airport, Batumi Airport or Turkey: train, bus and private transfer compared by time, price and comfort.",
      excerpt: "Train, bus or a car with a driver? How to reach Batumi from Tbilisi, Kutaisi Airport and the Turkish border, how long it takes and which option suits whom.",
      captions: ["Batumi seen from above", "Kutaisi, the usual stop on the way from the airport", "Batumi in the evening", "Sarpi, the border with Turkey"],
      intro: [
        "Batumi has its own airport, a railway station and a land border with Turkey half an hour away, so there is always more than one way in. Which is best depends on where you land and how much luggage you carry.",
        "Here are the options we explain to our guests most often, with realistic times. Public transport prices and timetables change, so check them again before you travel.",
      ],
      sections: [
        { id: "tbilisi-train", h: "Tbilisi to Batumi by train", p: [
          "The train is the most comfortable public option. Modern double-deck trains cover the route in roughly five hours and arrive at Batumi's station by the sea, a short taxi ride north of the old town.",
          "Second-class tickets start at around 35 GEL; first and business class cost more. In summer trains sell out days ahead. Buy only on the railway's own site or on tkt.ge, and take your passport: the name on the ticket must match.",
        ] },
        { id: "tbilisi-bus", h: "Tbilisi to Batumi by bus", p: [
          "Coaches and minibuses (marshrutkas) leave Tbilisi through the day and take about six hours, depending on stops and traffic. Expect to pay from about 35–40 GEL.",
          "Large coaches have more legroom and a luggage hold. A marshrutka usually leaves when it is full, which is flexible but less predictable.",
        ] },
        { id: "tbilisi-car", h: "Tbilisi to Batumi by car with a driver", routes: ["tbilisi-airport-to-batumi", "batumi-to-tbilisi"], p: [
          "By road it is about 375 km, or 5 hours 20 minutes of driving without stops. A private transfer costs more than a train ticket, but the price is for the whole car: for a family or a group of friends the difference per person is much smaller.",
          "It also goes door to door, at the hour you choose, and you can stop on the way: Mtskheta, Gori, Kutaisi or Prometheus Cave are all near the route. It is the simplest choice after a night flight into Tbilisi.",
        ] },
        { id: "kutaisi-airport", h: "Kutaisi Airport to Batumi", photo: 1, routes: ["kutaisi-airport-to-batumi", "batumi-to-kutaisi-airport"], p: [
          "Many low-cost flights land at Kutaisi Airport, about 140 km from Batumi. By car it takes around two hours.",
          "Shuttle buses to Batumi are timed to many flights and cost roughly 20–45 GEL. Check that one matches your arrival, especially at night. If your flight lands late or you have children and suitcases, book a car in advance: the driver waits for you at the airport.",
        ] },
        { id: "batumi-airport", h: "From Batumi Airport to the city", photo: 2, routes: ["batumi-airport-to-batumi"], p: [
          "Batumi Airport is only about 8 km from the centre, roughly 15 minutes by car. City buses run past the airport, and taxis wait outside; agree on the price before you get in or use an app.",
          "Most international routes are seasonal, with far more flights in summer than in winter.",
        ] },
        { id: "turkey", h: "From Turkey through Sarpi", photo: 3, routes: ["batumi-to-sarpi-border"], p: [
          "The Sarpi crossing is about 18 km south of Batumi. Intercity buses from Trabzon and other Turkish cities go through it; you get off with your documents, walk through both controls and continue on the other side.",
          "In July and August and on holidays queues can be long, so leave some spare time. From the border to central Batumi is about 25 minutes by car.",
        ] },
        { id: "which", h: "Which option should you choose?", p: ["In short:"], list: [
          "Travelling alone or as a couple from Tbilisi by day: the train.",
          "On the tightest budget: a bus or marshrutka.",
          "A family, a group or lots of luggage: a private car.",
          "Landing at night in Kutaisi or Tbilisi: a pre-booked transfer.",
          "Want to see something on the way: a car with stops.",
        ] },
      ],
      tips: [
        "Buy summer train tickets as early as you can.",
        "Tell your driver the flight number, so a delay is not a problem.",
        "Ask for a child seat when you book, not on the day.",
        "Keep some cash in lari for minibuses and small stops.",
        "In winter, allow extra time for the road between Tbilisi and western Georgia.",
      ],
      faqs: [
        { q: "How long does it take to get from Tbilisi to Batumi?", a: "About five hours by train, around six by bus and about 5 hours 20 minutes by car without stops." },
        { q: "How far is Kutaisi Airport from Batumi?", a: "About 140 km, or around two hours by car." },
        { q: "Is there a direct train from Kutaisi Airport to Batumi?", a: "For most travellers the train is not practical from the airport. A shuttle bus or a car is simpler." },
        { q: "Can I stop on the way from Tbilisi to Batumi?", a: "With a private car, yes. Tell us the stops when you book and we will plan the day around them." },
      ],
    },
    ka: {
      title: "როგორ მივიდეთ ბათუმში: მატარებელი, ავტობუსი, თვითმფრინავი თუ ტრანსფერი",
      metaTitle: "როგორ მივიდეთ ბათუმში თბილისიდან და ქუთაისის აეროპორტიდან",
      description: "ბათუმამდე გზა თბილისიდან, ქუთაისის აეროპორტიდან, ბათუმის აეროპორტიდან და თურქეთიდან: მატარებლის, ავტობუსისა და ტრანსფერის დრო, ფასი და კომფორტი.",
      excerpt: "მატარებელი, ავტობუსი თუ მანქანა მძღოლით? როგორ მოხვდეთ ბათუმში თბილისიდან, ქუთაისის აეროპორტიდან და თურქეთის საზღვრიდან, რა დრო სჭირდება და ვის რომელი ვარიანტი უხდება.",
      captions: ["ბათუმი ზემოდან", "ქუთაისი, აეროპორტიდან მომავალი გზის ხშირი გაჩერება", "საღამოს ბათუმი", "სარფი, საზღვარი თურქეთთან"],
      intro: [
        "ბათუმს საკუთარი აეროპორტი და რკინიგზის სადგური აქვს, თურქეთის საზღვარი კი ნახევარ საათშია, ამიტომ არჩევანი ყოველთვის არის. საუკეთესო ვარიანტი იმაზეა დამოკიდებული, სად ჩამოფრინდებით და რამდენი ბარგი გაქვთ.",
        "აქ არის ის ვარიანტები, რომლებზეც სტუმრები ყველაზე ხშირად გვეკითხებიან, რეალური დროებით. საზოგადოებრივი ტრანსპორტის ფასები და განრიგი იცვლება, ამიტომ გამგზავრებამდე გადაამოწმეთ.",
      ],
      sections: [
        { id: "tbilisi-train", h: "თბილისიდან ბათუმში მატარებლით", p: [
          "საზოგადოებრივ ტრანსპორტში მატარებელი ყველაზე კომფორტულია. თანამედროვე ორსართულიანი მატარებელი გზას დაახლოებით ხუთ საათში გადის და ზღვისპირა სადგურზე ჩერდება, საიდანაც ძველ ქალაქამდე ტაქსით ცოტა ხანია.",
          "მეორე კლასის ბილეთი დაახლოებით 35 ლარიდან იწყება, პირველი და ბიზნესკლასი უფრო ძვირია. ზაფხულში ბილეთები რამდენიმე დღით ადრე იყიდება. იყიდეთ მხოლოდ რკინიგზის საიტზე ან tkt.ge-ზე და თან იქონიეთ პირადობის დოკუმენტი: ბილეთზე იგივე სახელი უნდა ეწეროს.",
        ] },
        { id: "tbilisi-bus", h: "თბილისიდან ბათუმში ავტობუსით", p: [
          "ავტობუსები და სამარშრუტო ტაქსები თბილისიდან მთელი დღის განმავლობაში გადის და გზას დაახლოებით ექვსი საათი სჭირდება, გაჩერებებისა და მოძრაობის მიხედვით. ფასი დაახლოებით 35–40 ლარიდან იწყება.",
          "დიდ ავტობუსში მეტი ადგილია ფეხებისთვის და ბარგისთვის. სამარშრუტო ხშირად მაშინ გადის, როცა შეივსება, ამიტომ ზუსტი დრო წინასწარ ძნელი სათქმელია.",
        ] },
        { id: "tbilisi-car", h: "თბილისიდან ბათუმში მანქანით და მძღოლით", routes: ["tbilisi-airport-to-batumi", "batumi-to-tbilisi"], p: [
          "გზა დაახლოებით 375 კმ-ია, გაჩერებების გარეშე 5 საათი და 20 წუთი. კერძო ტრანსფერი მატარებლის ბილეთზე ძვირია, მაგრამ ფასი მთელ მანქანაზეა: ოჯახისთვის ან მეგობრებისთვის ერთ ადამიანზე განსხვავება გაცილებით მცირეა.",
          "მანქანა კარიდან კარამდე მიგიყვანთ, თქვენთვის სასურველ დროს, და გზად გაჩერებაც შეგიძლიათ: მცხეთა, გორი, ქუთაისი და პრომეთეს მღვიმე მარშრუტთან ახლოსაა. თბილისში ღამის ფრენის შემდეგ ეს ყველაზე მარტივი ვარიანტია.",
        ] },
        { id: "kutaisi-airport", h: "ქუთაისის აეროპორტიდან ბათუმში", photo: 1, routes: ["kutaisi-airport-to-batumi", "batumi-to-kutaisi-airport"], p: [
          "ბევრი ბიუჯეტური რეისი ქუთაისის აეროპორტში ჯდება, რომელიც ბათუმიდან დაახლოებით 140 კმ-შია. მანქანით გზას ორი საათი სჭირდება.",
          "ბათუმის ავტობუსები ბევრ რეისს ემთხვევა და დაახლოებით 20–45 ლარი ღირს. გადაამოწმეთ, არის თუ არა ავტობუსი თქვენი ჩამოფრენის დროს, განსაკუთრებით ღამით. თუ გვიან ჩამოფრინდებით, ან ბავშვებითა და ჩემოდნებით მოგზაურობთ, მანქანა წინასწარ დაჯავშნეთ: მძღოლი აეროპორტში დაგელოდებათ.",
        ] },
        { id: "batumi-airport", h: "ბათუმის აეროპორტიდან ქალაქში", photo: 2, routes: ["batumi-airport-to-batumi"], p: [
          "ბათუმის აეროპორტი ცენტრიდან სულ 8 კმ-შია, მანქანით დაახლოებით 15 წუთი. აეროპორტთან ქალაქის ავტობუსიც გადის და ტაქსიც დგას; ფასზე ჩაჯდომამდე შეთანხმდით ან აპლიკაცია გამოიყენეთ.",
          "საერთაშორისო რეისების უმეტესობა სეზონურია: ზაფხულში გაცილებით მეტია, ვიდრე ზამთარში.",
        ] },
        { id: "turkey", h: "თურქეთიდან სარფის გავლით", photo: 3, routes: ["batumi-to-sarpi-border"], p: [
          "სარფის საზღვარი ბათუმიდან დაახლოებით 18 კმ-ით სამხრეთითაა. აქ გადის ავტობუსები ტრაპიზონიდან და თურქეთის სხვა ქალაქებიდან; საზღვარზე საბუთებით ჩამოდიხართ, ორივე კონტროლს ფეხით გადიხართ და გზას მეორე მხრიდან აგრძელებთ.",
          "ივლის-აგვისტოსა და დღესასწაულებზე რიგი შეიძლება გრძელი იყოს, ამიტომ დრო მარაგით დაგეგმეთ. საზღვრიდან ბათუმის ცენტრამდე მანქანით დაახლოებით 25 წუთია.",
        ] },
        { id: "which", h: "რომელი ვარიანტი აირჩიოთ?", p: ["მოკლედ:"], list: [
          "მარტო ან წყვილად, თბილისიდან დღისით: მატარებელი.",
          "ყველაზე მცირე ბიუჯეტით: ავტობუსი ან სამარშრუტო.",
          "ოჯახით, ჯგუფით ან ბევრი ბარგით: კერძო მანქანა.",
          "ღამით ქუთაისში ან თბილისში ჩამოფრენისას: წინასწარ დაჯავშნილი ტრანსფერი.",
          "თუ გზად რამის ნახვა გინდათ: მანქანა გაჩერებებით.",
        ] },
      ],
      tips: [
        "ზაფხულში მატარებლის ბილეთი რაც შეიძლება ადრე იყიდეთ.",
        "მძღოლს რეისის ნომერი უთხარით, რომ დაგვიანებამ პრობლემა არ შექმნას.",
        "ბავშვის სავარძელი დაჯავშნისას მოითხოვეთ და არა მგზავრობის დღეს.",
        "სამარშრუტოსა და პატარა გაჩერებებისთვის ცოტა ნაღდი ფული იქონიეთ.",
        "ზამთარში თბილისსა და დასავლეთ საქართველოს შორის გზას მეტი დრო დაუთმეთ.",
      ],
      faqs: [
        { q: "რამდენი ხანი სჭირდება თბილისიდან ბათუმამდე გზას?", a: "მატარებლით დაახლოებით ხუთი საათი, ავტობუსით ექვსი, მანქანით გაჩერებების გარეშე კი 5 საათი და 20 წუთი." },
        { q: "რა მანძილია ქუთაისის აეროპორტიდან ბათუმამდე?", a: "დაახლოებით 140 კმ, მანქანით ორი საათი." },
        { q: "არის პირდაპირი მატარებელი ქუთაისის აეროპორტიდან ბათუმში?", a: "მგზავრების უმეტესობისთვის აეროპორტიდან მატარებელი მოუხერხებელია. ავტობუსი ან მანქანა უფრო მარტივია." },
        { q: "შეიძლება გაჩერება თბილისიდან ბათუმის გზაზე?", a: "კერძო მანქანით კი. დაჯავშნისას გვითხარით, სად გსურთ გაჩერება, და დღეს ამის მიხედვით დავგეგმავთ." },
      ],
    },
    ru: {
      title: "Как добраться до Батуми: поезд, автобус, самолёт или трансфер",
      metaTitle: "Как добраться до Батуми из Тбилиси и аэропорта Кутаиси",
      description: "Дорога в Батуми из Тбилиси, аэропорта Кутаиси, аэропорта Батуми и Турции: сравниваем поезд, автобус и трансфер по времени, цене и удобству.",
      excerpt: "Поезд, автобус или машина с водителем? Как доехать до Батуми из Тбилиси, аэропорта Кутаиси и от турецкой границы, сколько это занимает и кому что подойдёт.",
      captions: ["Батуми с высоты", "Кутаиси — частая остановка по пути из аэропорта", "Вечерний Батуми", "Сарпи, граница с Турцией"],
      intro: [
        "В Батуми есть свой аэропорт и железнодорожный вокзал, а до границы с Турцией полчаса езды, поэтому выбор есть всегда. Что лучше, зависит от того, куда вы прилетаете и сколько у вас вещей.",
        "Собрали варианты, о которых гости спрашивают нас чаще всего, с реальным временем в пути. Цены и расписания общественного транспорта меняются, поэтому перед поездкой проверьте их ещё раз.",
      ],
      sections: [
        { id: "tbilisi-train", h: "Из Тбилиси в Батуми на поезде", p: [
          "Поезд — самый удобный вид общественного транспорта. Современный двухэтажный состав идёт около пяти часов и приходит на вокзал у моря, откуда до старого города недалеко на такси.",
          "Билет второго класса стоит примерно от 35 лари, первый и бизнес-класс дороже. Летом места раскупают за несколько дней. Покупайте только на сайте железной дороги или на tkt.ge и возьмите паспорт: имя в билете должно совпадать.",
        ] },
        { id: "tbilisi-bus", h: "Из Тбилиси в Батуми на автобусе", p: [
          "Автобусы и маршрутки отправляются из Тбилиси в течение всего дня и идут около шести часов в зависимости от остановок и пробок. Цена — примерно от 35–40 лари.",
          "В больших автобусах просторнее и есть багажное отделение. Маршрутка обычно отправляется, когда заполнится, поэтому точное время предсказать трудно.",
        ] },
        { id: "tbilisi-car", h: "Из Тбилиси в Батуми на машине с водителем", routes: ["tbilisi-airport-to-batumi", "batumi-to-tbilisi"], p: [
          "По дороге это около 375 км, или 5 часов 20 минут без остановок. Трансфер дороже билета на поезд, но цена указана за всю машину: для семьи или компании разница на человека намного меньше.",
          "Машина везёт от двери до двери в удобное вам время, и по пути можно остановиться: Мцхета, Гори, Кутаиси и пещера Прометея лежат рядом с маршрутом. После ночного рейса в Тбилиси это самый простой вариант.",
        ] },
        { id: "kutaisi-airport", h: "Из аэропорта Кутаиси в Батуми", photo: 1, routes: ["kutaisi-airport-to-batumi", "batumi-to-kutaisi-airport"], p: [
          "Многие бюджетные рейсы прилетают в аэропорт Кутаиси, это около 140 км от Батуми. На машине дорога занимает примерно два часа.",
          "Автобусы в Батуми подстроены под многие рейсы и стоят примерно 20–45 лари. Проверьте, есть ли автобус ко времени вашего прилёта, особенно ночью. Если рейс поздний или вы едете с детьми и чемоданами, закажите машину заранее: водитель встретит вас в аэропорту.",
        ] },
        { id: "batumi-airport", h: "Из аэропорта Батуми в город", photo: 2, routes: ["batumi-airport-to-batumi"], p: [
          "Аэропорт Батуми всего в 8 км от центра, примерно 15 минут на машине. Мимо аэропорта ходит городской автобус, у выхода стоят такси; договоритесь о цене до посадки или вызовите машину через приложение.",
          "Большинство международных рейсов сезонные: летом их намного больше, чем зимой.",
        ] },
        { id: "turkey", h: "Из Турции через Сарпи", photo: 3, routes: ["batumi-to-sarpi-border"], p: [
          "Пограничный переход Сарпи находится примерно в 18 км к югу от Батуми. Через него идут автобусы из Трабзона и других турецких городов: на границе вы выходите с документами, пешком проходите оба контроля и продолжаете путь с другой стороны.",
          "В июле, августе и в праздники очередь бывает длинной, поэтому оставьте запас времени. От границы до центра Батуми около 25 минут на машине.",
        ] },
        { id: "which", h: "Что выбрать?", p: ["Коротко:"], list: [
          "Один или вдвоём, днём из Тбилиси: поезд.",
          "Минимальный бюджет: автобус или маршрутка.",
          "Семья, компания или много багажа: машина с водителем.",
          "Ночной прилёт в Кутаиси или Тбилиси: заранее заказанный трансфер.",
          "Хочется что-то посмотреть по дороге: машина с остановками.",
        ] },
      ],
      tips: [
        "Летом покупайте билеты на поезд как можно раньше.",
        "Сообщите водителю номер рейса, тогда задержка не станет проблемой.",
        "Детское кресло просите при бронировании, а не в день поездки.",
        "Держите немного наличных лари для маршруток и небольших остановок.",
        "Зимой закладывайте больше времени на дорогу между Тбилиси и Западной Грузией.",
      ],
      faqs: [
        { q: "Сколько ехать из Тбилиси в Батуми?", a: "Около пяти часов на поезде, примерно шесть на автобусе и около 5 часов 20 минут на машине без остановок." },
        { q: "Сколько от аэропорта Кутаиси до Батуми?", a: "Около 140 км, примерно два часа на машине." },
        { q: "Есть ли прямой поезд из аэропорта Кутаиси в Батуми?", a: "Большинству путешественников поезд из аэропорта неудобен. Проще автобус или машина." },
        { q: "Можно ли останавливаться по дороге из Тбилиси в Батуми?", a: "На машине с водителем — да. Назовите остановки при бронировании, и мы спланируем день с ними." },
      ],
    },
    tr: {
      title: "Batum'a Nasıl Gidilir: Tren, Otobüs, Uçak veya Özel Transfer",
      metaTitle: "Batum'a Nasıl Gidilir? Tiflis, Kutaisi ve Sarp'tan Ulaşım",
      description: "Tiflis'ten, Kutaisi Havalimanı'ndan, Batum Havalimanı'ndan ve Türkiye'den Batum'a ulaşım: tren, otobüs ve özel transferin süresi, fiyatı ve konforu.",
      excerpt: "Tren mi, otobüs mü, şoförlü araç mı? Tiflis'ten, Kutaisi Havalimanı'ndan ve Sarp sınırından Batum'a nasıl gidilir, ne kadar sürer ve hangisi kime uygundur.",
      captions: ["Yukarıdan Batum", "Kutaisi, havalimanı yolunda sık verilen bir mola", "Akşam Batum", "Sarp, Türkiye sınırı"],
      intro: [
        "Batum'un kendi havalimanı ve tren istasyonu var, Türkiye sınırı da yarım saat uzakta; yani her zaman birden fazla seçenek bulunur. En iyisi nereye indiğinize ve ne kadar bagajınız olduğuna bağlıdır.",
        "Misafirlerimizin en çok sorduğu seçenekleri gerçekçi sürelerle bir araya getirdik. Toplu taşıma fiyatları ve saatleri değişir; yola çıkmadan önce yeniden kontrol edin.",
      ],
      sections: [
        { id: "turkey", h: "Türkiye'den Sarp Sınır Kapısı ile", photo: 3, routes: ["batumi-to-sarpi-border"], p: [
          "Sarp Sınır Kapısı Batum'un yaklaşık 18 km güneyindedir. Trabzon'dan ve Türkiye'nin başka şehirlerinden gelen otobüsler buradan geçer; belgelerinizle inip iki kontrolü de yürüyerek geçer, karşı tarafta yola devam edersiniz.",
          "Temmuz, ağustos ve bayramlarda kuyruk uzun olabilir, zaman payı bırakın. Sınırdan Batum merkezi arabayla yaklaşık 25 dakikadır.",
        ] },
        { id: "batumi-airport", h: "Batum Havalimanı'ndan şehre", photo: 2, routes: ["batumi-airport-to-batumi"], p: [
          "Batum Havalimanı merkeze yalnızca 8 km uzaktadır, arabayla yaklaşık 15 dakika sürer. Havalimanından şehir otobüsü geçer, çıkışta taksiler bekler; binmeden önce fiyatta anlaşın ya da uygulama kullanın.",
          "Uluslararası uçuşların çoğu mevsimliktir; yazın kışa göre çok daha fazla sefer vardır.",
        ] },
        { id: "kutaisi-airport", h: "Kutaisi Havalimanı'ndan Batum'a", photo: 1, routes: ["kutaisi-airport-to-batumi", "batumi-to-kutaisi-airport"], p: [
          "Birçok ucuz uçuş, Batum'a yaklaşık 140 km uzaktaki Kutaisi Havalimanı'na iner. Arabayla yol yaklaşık iki saattir.",
          "Batum otobüsleri birçok uçuşa göre ayarlanır ve yaklaşık 20–45 lari tutar. Özellikle gece iniyorsanız uçuşunuza uygun sefer olup olmadığını kontrol edin. Geç saatte iniyorsanız ya da çocuk ve bavullarla geliyorsanız aracı önceden ayırtın: şoför sizi havalimanında bekler.",
        ] },
        { id: "tbilisi-train", h: "Tiflis'ten Batum'a trenle", p: [
          "Tren, toplu taşımanın en konforlu yoludur. Modern iki katlı trenler yolu yaklaşık beş saatte alır ve deniz kenarındaki istasyona varır; eski şehir oradan taksiyle kısa bir mesafededir.",
          "İkinci sınıf bilet yaklaşık 35 lariden başlar, birinci ve business sınıf daha pahalıdır. Yazın biletler günler önceden tükenir. Yalnızca demiryolunun kendi sitesinden ya da tkt.ge'den alın ve pasaportunuzu yanınıza alın: biletteki isim aynı olmalıdır.",
        ] },
        { id: "tbilisi-bus", h: "Tiflis'ten Batum'a otobüsle", p: [
          "Otobüsler ve minibüsler (marşrutka) gün boyunca Tiflis'ten kalkar; molalara ve trafiğe göre yol yaklaşık altı saat sürer. Fiyat yaklaşık 35–40 lariden başlar.",
          "Büyük otobüslerde yer daha geniştir ve bagaj bölümü vardır. Marşrutka genellikle dolunca kalkar, bu yüzden saatini kestirmek zordur.",
        ] },
        { id: "tbilisi-car", h: "Tiflis'ten Batum'a şoförlü araçla", routes: ["tbilisi-airport-to-batumi", "batumi-to-tbilisi"], p: [
          "Karayoluyla yaklaşık 375 km, molasız 5 saat 20 dakikadır. Özel transfer tren biletinden pahalıdır ama fiyat aracın tamamı içindir: bir aile ya da arkadaş grubu için kişi başı fark çok daha küçüktür.",
          "Araç istediğiniz saatte kapıdan kapıya götürür ve yolda durabilirsiniz: Mtsheta, Gori, Kutaisi ve Prometheus Mağarası rotaya yakındır. Tiflis'e gece uçuşuyla inenler için en kolay seçenektir.",
        ] },
        { id: "which", h: "Hangisini seçmeli?", p: ["Kısaca:"], list: [
          "Tiflis'ten gündüz, tek başına ya da iki kişi: tren.",
          "En düşük bütçe: otobüs ya da marşrutka.",
          "Aile, grup ya da çok bagaj: şoförlü özel araç.",
          "Kutaisi'ye ya da Tiflis'e gece iniş: önceden ayırtılmış transfer.",
          "Yolda bir yer görmek isteyenler: molalı özel araç.",
        ] },
      ],
      tips: [
        "Yazın tren biletinizi olabildiğince erken alın.",
        "Şoföre uçuş numaranızı verin; gecikme sorun olmaz.",
        "Çocuk koltuğunu yolculuk günü değil, rezervasyon sırasında isteyin.",
        "Minibüsler ve küçük molalar için biraz nakit lari bulundurun.",
        "Kışın Tiflis ile Batı Gürcistan arasındaki yola fazladan zaman ayırın.",
      ],
      faqs: [
        { q: "Sarp sınırından Batum ne kadar sürer?", a: "Yaklaşık 18 km'dir ve arabayla 25 dakika kadar sürer. Sınırdaki bekleme süresi buna dahil değildir." },
        { q: "Tiflis'ten Batum'a yol ne kadar sürer?", a: "Trenle yaklaşık beş, otobüsle altı saat; arabayla molasız 5 saat 20 dakika." },
        { q: "Kutaisi Havalimanı Batum'a ne kadar uzak?", a: "Yaklaşık 140 km, arabayla iki saat kadar." },
        { q: "Tiflis–Batum yolunda mola verilebilir mi?", a: "Özel araçla evet. Rezervasyonda durmak istediğiniz yerleri yazın, günü ona göre planlayalım." },
      ],
    },
    ar: {
      title: "كيف تصل إلى باتومي: القطار أو الحافلة أو الطائرة أو التوصيل الخاص",
      metaTitle: "كيف تصل إلى باتومي من تبليسي ومطار كوتايسي",
      description: "الطريق إلى باتومي من تبليسي ومطار كوتايسي ومطار باتومي وتركيا: مقارنة بين القطار والحافلة والتوصيل الخاص من حيث الوقت والسعر والراحة.",
      excerpt: "قطار أم حافلة أم سيارة مع سائق؟ كيف تصل إلى باتومي من تبليسي ومطار كوتايسي والحدود التركية، وكم يستغرق الطريق، وأي خيار يناسبك.",
      captions: ["باتومي من الأعلى", "كوتايسي، محطة شائعة في الطريق من المطار", "باتومي مساءً", "ساربي، الحدود مع تركيا"],
      intro: [
        "في باتومي مطار ومحطة قطار، والحدود مع تركيا على بعد نحو نصف ساعة، لذلك لديك دائماً أكثر من خيار. الأفضل يعتمد على مكان وصولك وعدد حقائبك.",
        "جمعنا هنا الخيارات التي يسألنا عنها الضيوف أكثر من غيرها، مع أوقات واقعية. تتغير أسعار النقل العام ومواعيده، فتحقق منها مجدداً قبل السفر.",
      ],
      sections: [
        { id: "tbilisi-car", h: "من تبليسي إلى باتومي بسيارة مع سائق", routes: ["tbilisi-airport-to-batumi", "batumi-to-tbilisi"], p: [
          "المسافة بالطريق نحو 375 كم، أي 5 ساعات و20 دقيقة دون توقف. التوصيل الخاص أغلى من تذكرة القطار، لكن السعر للسيارة كاملة، فيصبح الفرق للشخص الواحد أقل بكثير للعائلات والمجموعات.",
          "تنقلك السيارة من الباب إلى الباب في الوقت الذي تختاره، ويمكنك التوقف في الطريق: متسخيتا وغوري وكوتايسي وكهف بروميثيوس كلها قريبة من المسار. وهو أسهل خيار بعد رحلة ليلية إلى تبليسي.",
        ] },
        { id: "kutaisi-airport", h: "من مطار كوتايسي إلى باتومي", photo: 1, routes: ["kutaisi-airport-to-batumi", "batumi-to-kutaisi-airport"], p: [
          "تهبط رحلات اقتصادية كثيرة في مطار كوتايسي، على بعد نحو 140 كم من باتومي. ويستغرق الطريق بالسيارة ساعتين تقريباً.",
          "تتوافق حافلات باتومي مع كثير من الرحلات وتكلف نحو 20 إلى 45 لاري. تأكد من وجود حافلة عند وصولك، وخاصة ليلاً. وإذا كانت رحلتك متأخرة أو كنت مع أطفال وحقائب، فاحجز سيارة مسبقاً، وسينتظرك السائق في المطار.",
        ] },
        { id: "batumi-airport", h: "من مطار باتومي إلى المدينة", photo: 2, routes: ["batumi-airport-to-batumi"], p: [
          "يبعد مطار باتومي نحو 8 كم فقط عن المركز، أي نحو 15 دقيقة بالسيارة. تمر حافلة المدينة بالمطار وتنتظر سيارات الأجرة في الخارج؛ اتفق على السعر قبل الركوب أو استخدم تطبيقاً.",
          "معظم الرحلات الدولية موسمية، وعددها في الصيف أكبر بكثير منه في الشتاء.",
        ] },
        { id: "tbilisi-train", h: "من تبليسي إلى باتومي بالقطار", p: [
          "القطار أكثر وسائل النقل العام راحة. تقطع القطارات الحديثة ذات الطابقين الطريق في نحو خمس ساعات وتصل إلى محطة قرب البحر، على مسافة قصيرة بسيارة الأجرة من المدينة القديمة.",
          "تبدأ تذكرة الدرجة الثانية من نحو 35 لاري، والدرجة الأولى ودرجة الأعمال أغلى. في الصيف تنفد التذاكر قبل أيام. اشترِ فقط من موقع السكك الحديدية أو من tkt.ge، واحمل جواز سفرك، فيجب أن يطابق الاسم التذكرة.",
        ] },
        { id: "tbilisi-bus", h: "من تبليسي إلى باتومي بالحافلة", p: [
          "تنطلق الحافلات والحافلات الصغيرة (مارشروتكا) من تبليسي طوال اليوم، وتستغرق نحو ست ساعات حسب التوقفات والازدحام. يبدأ السعر من نحو 35 إلى 40 لاري.",
          "الحافلات الكبيرة أوسع وفيها مكان للأمتعة. أما المارشروتكا فتنطلق عادةً عندما تمتلئ، فيصعب توقع موعدها بدقة.",
        ] },
        { id: "turkey", h: "من تركيا عبر ساربي", photo: 3, routes: ["batumi-to-sarpi-border"], p: [
          "يقع معبر ساربي على بعد نحو 18 كم جنوب باتومي. تمر به حافلات من طرابزون ومدن تركية أخرى؛ تنزل بوثائقك وتعبر نقطتي التفتيش سيراً ثم تكمل من الجانب الآخر.",
          "في يوليو وأغسطس وفي الأعياد قد يطول الانتظار، فاترك وقتاً إضافياً. ومن الحدود إلى وسط باتومي نحو 25 دقيقة بالسيارة.",
        ] },
        { id: "which", h: "أي خيار تختار؟", p: ["باختصار:"], list: [
          "عائلة أو مجموعة أو أمتعة كثيرة: سيارة خاصة مع سائق.",
          "وصول ليلي إلى كوتايسي أو تبليسي: توصيل محجوز مسبقاً.",
          "شخص أو شخصان من تبليسي نهاراً: القطار.",
          "أقل ميزانية: حافلة أو مارشروتكا.",
          "تريد رؤية معالم في الطريق: سيارة مع توقفات.",
        ] },
      ],
      tips: [
        "في الصيف اشترِ تذاكر القطار في أبكر وقت ممكن.",
        "أعطِ السائق رقم رحلتك حتى لا يكون التأخير مشكلة.",
        "اطلب مقعد الأطفال عند الحجز وليس في يوم السفر.",
        "احتفظ ببعض النقد باللاري للحافلات الصغيرة والتوقفات.",
        "في الشتاء اترك وقتاً إضافياً للطريق بين تبليسي وغرب جورجيا.",
      ],
      faqs: [
        { q: "كم تستغرق الرحلة من تبليسي إلى باتومي؟", a: "نحو خمس ساعات بالقطار وست ساعات بالحافلة، ونحو 5 ساعات و20 دقيقة بالسيارة دون توقف." },
        { q: "كم يبعد مطار كوتايسي عن باتومي؟", a: "نحو 140 كم، أي ساعتان تقريباً بالسيارة." },
        { q: "هل يوجد قطار مباشر من مطار كوتايسي إلى باتومي؟", a: "القطار غير عملي من المطار لمعظم المسافرين. الحافلة أو السيارة أسهل." },
        { q: "هل يمكن التوقف في الطريق من تبليسي إلى باتومي؟", a: "نعم، بالسيارة الخاصة. أخبرنا بالتوقفات عند الحجز ونخطط اليوم على أساسها." },
      ],
    },
  },
};

export default article;
