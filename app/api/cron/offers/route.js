import { NextResponse } from "next/server";
import { sendDueOffers } from "../../../lib/server/inboxAi";
import { hasCronSecret, openCronRunAllowed } from "../../../lib/server/cronGuard";

// Sends the customer a proposed price the manager has not answered within 15
// minutes (inboxAi.js sendDueOffers). Called every 10 minutes by
// .github/workflows/offers.yml (with CRON_SECRET), and after every Meta webhook
// (directly, not over HTTP). It only ever sends offers that are due, once.
// Without the secret it still works, but does real work at most once a
// minute for the whole site, so calling it in a loop costs nothing but the
// (cheap) invocation.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  if (!hasCronSecret(request) && !(await openCronRunAllowed("offers", 60))) {
    return NextResponse.json({ skipped: "throttled" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    return NextResponse.json(await sendDueOffers());
  } catch (err) {
    console.error("[cron offers]", err?.message || err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
