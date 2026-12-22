// Tells the IndexNow engines (Bing, Yandex, Naver, Seznam, Yep…) about pages
// of the LIVE site, read from its sitemap. Run once after a deploy that added
// or rewrote pages; price and tour edits in the admin are announced by themselves.
//
//   npm run indexnow -- /transfers     every URL containing "/transfers"
//   npm run indexnow -- /transfers --dry   only list them
const SITE = "https://www.georgiatrips.ge";
const KEY = "fea8c9c6ed06ed29e6320d0e64d9556e"; // public, see app/lib/server/indexNow.js
const args = process.argv.slice(2);
const dry = args.includes("--dry");
const filter = args.find((a) => !a.startsWith("--"));
if (!filter) {
  console.error("Which pages? For example: npm run indexnow -- /transfers");
  process.exit(1);
}
const xml = await (await fetch(`${SITE}/sitemap.xml`)).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((url) => url.includes(filter));
console.log(`${urlList.length} URLs`);
if (dry || urlList.length === 0) {
  console.log(urlList.join("\n"));
} else {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
  });
  console.log(`IndexNow answered ${res.status} (200 or 202 = accepted)`);
  if (!res.ok) process.exit(1);
}
