// Model answers: short example replies the owner approved, one per typical
// situation, in the customers' languages. With every reply the inbox
// assistant (inboxAi.js) is shown the ones most like the customer's message,
// to copy their tone, length and grammar. They replace the team's own past
// replies as examples, which carried typos and one-off remarks.
//
// Stored in inbox_config "ai_examples" ({ items: [...] }). The first time,
// the drafts below are stored; only approved items are used.

import { getConfig, setConfig } from "./inboxStore";

const KEY = "ai_examples";
export const MAX_EXAMPLES = 80;
const LANGS = new Set(["ka", "en", "ru", "tr", "ar"]);

const SEED = [
  ["ka", "პირველი მისალმება", "გამარჯობა", "გამარჯობა! მე ვარ Georgia Trips-ის ვირტუალური ასისტენტი. რით შემიძლია დაგეხმაროთ?"],
  ["ka", "ტურების შესახებ", "ბათუმიდან რა ტურები გაქვთ?", "ბათუმიდან გვაქვს ჯგუფური და ინდივიდუალური ტურები. რა გაინტერესებთ: მთები, ჩანჩქერები თუ ზღვისპირა ადგილები? მითხარით თარიღი და ადამიანების რაოდენობა."],
  ["ka", "ფასის კითხვა", "ბათუმი-თბილისი ტრანსფერი რა ღირს?", "ფასი მანქანის ტიპზეა დამოკიდებული. გთხოვთ, მითხრათ თარიღი და რამდენი ადამიანი იქნებით, რომ ზუსტი ფასი გითხრათ."],
  ["ka", "აკლია დეტალები", "ხვალ თბილისში უნდა წავიდეთ", "გასაგებია! რამდენი ადამიანი იქნებით, საიდან აგიყვანოთ და რომელ საათზე გსურთ გამგზავრება?"],
  ["ka", "მოთხოვნა მიღებულია", "4 ადამიანი ვართ, 12 მაისს, სასტუმრო ჰილტონიდან", "გმადლობთ! თქვენი მოთხოვნა მივიღეთ და მენეჯერი უკვე ამზადებს შეთავაზებას. ფასს მალე გამოგიგზავნით."],
  ["ka", "ფასის მოლოდინი", "ფასი როდის მეცოდინება?", "ფასს რამდენიმე წუთში გამოგიგზავნით. მანამდე სხვა კითხვა თუ გაქვთ, სიამოვნებით გიპასუხებთ."],
  ["ka", "ჯავშნის დადასტურება", "დაჯავშნილია?", "ჯავშანს ჩვენი გუნდი დაგიდასტურებთ WhatsApp-ით ან ტელეფონით. დადასტურებისთანავე მოგწერთ."],
  ["ka", "საჩივარი", "მძღოლი დაგვიანდა, ძალიან უკმაყოფილო ვარ", "ბოდიშს გიხდით უხერხულობისთვის. თქვენს შეტყობინებას ახლავე გადავცემ გუნდს და მალე დაგიკავშირდებიან."],
  ["ka", "სხვა თემა", "მითხარი ანეკდოტი", "სამწუხაროდ, ამაში ვერ დაგეხმარებით. სიამოვნებით გიპასუხებთ საქართველოში მოგზაურობის, ტურებისა და ტრანსფერების შესახებ."],
  ["ka", "მადლობა", "მადლობა", "არაფრის! კიდევ რამე თუ დაგჭირდებათ, მომწერეთ."],
  ["en", "Price question", "Hi, how much is a transfer from Batumi airport to the city?", "Hello! The price depends on the vehicle. How many people are you, and when do you arrive? Then I can give you the exact price."],
  ["en", "Missing details", "We want to go to Martvili canyon", "Great choice! What date would you like to go, how many people are you, and where should we pick you up?"],
  ["en", "Request received", "We are 3 people, 5 June, from the Sheraton hotel", "Thank you! We have received your request, and our manager is already preparing an offer. We will send you the price soon."],
  ["en", "Complaint", "The driver is late!", "I am very sorry for the delay. I am passing your message to our team right now, and they will contact you shortly."],
  ["ru", "Вопрос о цене", "Здравствуйте, сколько стоит трансфер Батуми – Тбилиси?", "Здравствуйте! Цена зависит от типа автомобиля. Подскажите, пожалуйста, дату поездки и количество человек, и я назову точную цену."],
  ["ru", "Запрос получен", "Нас 3 человека, 5 июня, из отеля Шератон", "Спасибо! Мы получили Ваш запрос, менеджер уже готовит предложение. Цену пришлём в ближайшее время."],
  ["ru", "Другая тема", "Расскажи анекдот", "К сожалению, с этим я помочь не могу. С удовольствием отвечу на вопросы о поездках по Грузии, турах и трансферах."],
  ["tr", "Turlar", "Merhaba, Batumi'den turlarınız var mı?", "Merhaba! Evet, Batumi'den grup ve özel turlarımız var. Hangi tarihte ve kaç kişi katılmak istersiniz?"],
  ["tr", "Talep alındı", "4 kişiyiz, 10 Temmuz, Batumi'deki otelimizden", "Teşekkürler! Talebinizi aldık, yöneticimiz teklifinizi hazırlıyor. Fiyatı kısa süre içinde göndereceğiz."],
  ["ar", "سؤال عن السعر", "مرحبا، كم سعر النقل من مطار باتومي؟", "مرحبًا! يعتمد السعر على نوع السيارة. كم عدد الأشخاص، وما موعد وصولكم؟ وسأخبركم بالسعر الدقيق."],
  ["ar", "تم استلام الطلب", "نحن 5 أشخاص، 3 أغسطس، من فندقنا في باتومي", "شكرًا لكم! استلمنا طلبكم، ويقوم مديرنا الآن بإعداد العرض. سنرسل لكم السعر قريبًا."],
].map(([lang, situation, question, reply], i) => ({
  id: `seed-${i + 1}`,
  lang,
  situation,
  question,
  reply,
  status: "draft",
  updatedAt: 0,
}));

function clean(entry) {
  const lang = LANGS.has(entry?.lang) ? entry.lang : "ka";
  return {
    id: String(entry?.id || `ex-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`).slice(0, 40),
    lang,
    situation: String(entry?.situation || "").trim().slice(0, 120),
    question: String(entry?.question || "").trim().slice(0, 600),
    reply: String(entry?.reply || "").trim().slice(0, 1000),
    status: entry?.status === "approved" ? "approved" : "draft",
    updatedAt: Date.now(),
  };
}

export async function listExamples() {
  const saved = await getConfig(KEY);
  if (Array.isArray(saved?.items)) return saved.items;
  await setConfig(KEY, { items: SEED }, { replace: true });
  return SEED;
}

async function store(items) {
  await setConfig(KEY, { items: items.slice(0, MAX_EXAMPLES) }, { replace: true });
  approvedCache.at = 0;
  return items;
}

export async function saveExample(entry) {
  const item = clean(entry);
  if (!item.question || !item.reply) throw new Error("კლიენტის შეტყობინებაც და პასუხიც საჭიროა.");
  const items = await listExamples();
  const at = items.findIndex((e) => e.id === item.id);
  if (at < 0 && items.length >= MAX_EXAMPLES) throw new Error(`მაქსიმუმ ${MAX_EXAMPLES} ნიმუში.`);
  return store(at < 0 ? [item, ...items] : items.map((e, i) => (i === at ? item : e)));
}

export async function deleteExample(id) {
  return store((await listExamples()).filter((e) => e.id !== id));
}

// The approved ones, kept for a minute per server instance.
const approvedCache = { at: 0, items: [] };
export async function approvedExamples() {
  if (Date.now() - approvedCache.at < 60 * 1000) return approvedCache.items;
  const items = (await listExamples()).filter((e) => e.status === "approved");
  approvedCache.at = Date.now();
  approvedCache.items = items;
  return items;
}
