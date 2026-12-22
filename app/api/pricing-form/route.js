import { NextResponse } from "next/server";
import { FormError, formForToken } from "../../lib/server/pricingQuestionnaire";
import { readJsonBody, RequestError } from "../../lib/server/requestGuards";

// Saves one answer of the transfer pricing questionnaire (/pricing-form/<token>).
//   POST { token, id, value, status, note }
// The link is the key: a wrong or switched-off one gets 404.
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    // Read with a hard size cap, also when the client sent no Content-Length.
    const body = await readJsonBody(request, 100 * 1024).catch((err) => {
      if (err instanceof RequestError) throw new FormError(err.code, err.status);
      throw err;
    });
    if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 60000) {
      throw new FormError("bad_request");
    }
    const form = await formForToken(body.token);
    if (!form) throw new FormError("not_found", 404);
    const entry = await form.saveAnswer(body);
    return NextResponse.json({ ok: true, entry });
  } catch (err) {
    if (!(err instanceof FormError)) console.error("[pricing-form]", err);
    return NextResponse.json({ error: err?.message || "error" }, { status: err?.status || 500 });
  }
}
