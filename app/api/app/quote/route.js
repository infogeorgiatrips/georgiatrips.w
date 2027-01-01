import { NextResponse } from "next/server";
import { loadTransferPrices } from "../../../lib/server/cachedData";
import { parsePoint } from "../../../lib/server/appPayload";
import { quoteTransfer } from "../../../lib/transfers/transferQuote";

// Transfer fares for the Android app, from the same price list as the site's
// calculator: GET ?from=lat,lng&to=lat,lng&km=120&date=2027-01-05.
// kind: "fixed" | "estimate" | "operator" (the team names a price) | "not_served".
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const from = parsePoint(searchParams.get("from"));
  const to = parsePoint(searchParams.get("to"));
  if (!from || !to) return NextResponse.json({ error: "invalid_points" }, { status: 400 });
  const km = Number(searchParams.get("km"));
  const date = searchParams.get("date") || "";
  try {
    await loadTransferPrices();
    const quote = quoteTransfer(from, to, {
      distanceKm: km > 0 && km < 1500 ? km : null,
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    });
    if (!quote) return NextResponse.json({ error: "no_quote" }, { status: 404 });
    return NextResponse.json(
      { kind: quote.kind, fares: quote.fares, distanceKm: quote.distanceKm },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" } }
    );
  } catch (err) {
    console.error("[api/app/quote]", err?.message || err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
