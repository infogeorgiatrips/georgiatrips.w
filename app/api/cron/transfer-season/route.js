import { NextResponse, after } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { hasCronSecret } from "../../../lib/server/cronGuard";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { submitToIndexNow } from "../../../lib/server/indexNow";

// Transfer prices are by season (transfers/seasonalPrices.js) and the route
// pages are static, so when a season starts (1 Mar, Jun, Sep, Dec — see
// vercel.json "crons") the "transfers" pages are rebuilt with the new
// season's prices. The header photos change with the season as well
// (lib/seasonPhotos.js), so every page is rebuilt on its next visit.
// Four calls a year. Vercel Cron (CRON_SECRET) or an admin.
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!hasCronSecret(request)) {
    const admin = await requireAdmin(request);
    if (admin.error) return NextResponse.json({ ok: false }, { status: 401 });
  }
  revalidateTag("transfers", { expire: 0 });
  revalidatePath("/[locale]", "layout");
  // The prices on these pages just changed: tell Bing, Yandex, Naver, Seznam.
  after(() => submitToIndexNow(["/transfers"]).catch((err) => console.warn("[indexNow]", err.message)));
  return NextResponse.json({ ok: true, revalidated: "transfers", at: Date.now() });
}
