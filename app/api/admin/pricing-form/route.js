import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { SITE_URL } from "../../../lib/siteConfig";
import { FORMS } from "../../../lib/server/pricingQuestionnaire";

// Admin panel → "ფასების კითხვარი". ?form=seasonal for the seasonal price
// questionnaire (route × season × vehicle), else the main one.
//   GET                         link, progress, last change
//   GET ?export=1               all answers as JSON (TRANSFER_PRICING_ANSWERS.json)
//   GET ?raw=1                  the stored answers by question id (seasonal: to fill the price table)
//   POST { action: "new-link" } a new link (the old one stops working)
//   POST { action: "disable" }  switch the link off
export const dynamic = "force-dynamic";

const formOf = (request) => FORMS[new URL(request.url).searchParams.get("form")] || FORMS.main;
const linkFor = (token) => (token ? `${SITE_URL}/pricing-form/${token}` : "");

export async function GET(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });
  try {
    const form = formOf(request);
    const params = new URL(request.url).searchParams;
    const state = await form.getState();
    if (params.get("export")) {
      const file = form === FORMS.seasonal ? "TRANSFER_SEASONAL_PRICES_ANSWERS.json" : "TRANSFER_PRICING_ANSWERS.json";
      return new NextResponse(JSON.stringify(form.exportAnswers(state), null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${file}"`,
        },
      });
    }
    if (params.get("raw")) return NextResponse.json({ answers: state.answers, updatedAt: state.updatedAt });
    return NextResponse.json({ link: linkFor(state.token), updatedAt: state.updatedAt, progress: form.progress(state.answers) });
  } catch (err) {
    console.error("[admin pricing-form]", err);
    return NextResponse.json({ error: err?.message || "error" }, { status: 500 });
  }
}

export async function POST(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });
  try {
    const form = formOf(request);
    const { action } = await request.json().catch(() => ({}));
    if (action === "new-link") return NextResponse.json({ link: linkFor(await form.newToken()) });
    if (action === "disable") {
      await form.disableLink();
      return NextResponse.json({ link: "" });
    }
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    console.error("[admin pricing-form]", err);
    return NextResponse.json({ error: err?.message || "error" }, { status: 500 });
  }
}
