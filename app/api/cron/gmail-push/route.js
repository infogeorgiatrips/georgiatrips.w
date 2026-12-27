import { NextResponse, after } from "next/server";
import { createPublicKey, verify } from "node:crypto";
import { mailReady, newMailSince, syncMail } from "../../../lib/server/mailReader";
import { keyForAddress } from "../../../lib/server/gmailApi";

// Gmail push (see mailReader.js): Google Pub/Sub calls this when the inbox
// or spam changes, and the new mails are read at once. The call carries a
// Google-signed token (the push subscription's "authentication" with the
// service account below); anything else is turned away, so no one else can
// make the site spend Vercel time or AI requests. Under /api/cron/, which
// proxy.js leaves alone (Pub/Sub's user agent is not a browser's).
export const dynamic = "force-dynamic";
// Up to 24 s until the customer stops typing, then up to 40 s for the models.
export const maxDuration = 120;

const PUSH_ACCOUNT = process.env.GMAIL_PUSH_ACCOUNT || "gmail-push@georgiatripsge.iam.gserviceaccount.com";
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
let keys = { at: 0, list: [] };

async function googleKeys(kid) {
  if (!keys.list.some((k) => k.kid === kid) || Date.now() - keys.at > 6 * 60 * 60 * 1000) {
    const res = await fetch(CERTS, { signal: AbortSignal.timeout(8000) });
    keys = { at: Date.now(), list: (await res.json()).keys || [] };
  }
  return keys.list.find((k) => k.kid === kid);
}

const part = (text) => JSON.parse(Buffer.from(text, "base64url").toString("utf8"));

async function fromPubSub(request) {
  const [, jwt] = (request.headers.get("authorization") || "").split(" ");
  const [head, body, sig] = String(jwt || "").split(".");
  if (!head || !body || !sig) return false;
  const header = part(head);
  const claims = part(body);
  const jwk = header.alg === "RS256" && (await googleKeys(header.kid));
  if (!jwk) return false;
  const signed = verify("RSA-SHA256", Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig, "base64url"));
  const audience = new URL(request.url);
  return (
    signed &&
    ["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) &&
    claims.email === PUSH_ACCOUNT &&
    claims.email_verified === true &&
    Number(claims.exp) * 1000 > Date.now() &&
    String(claims.aud || "").replace(/\/$/, "").endsWith(audience.pathname)
  );
}

export async function POST(request) {
  const ok = await fromPubSub(request).catch(() => false);
  if (!ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Gmail's note: { emailAddress, historyId }, base64 in message.data.
  const push = await request.json().catch(() => ({}));
  let historyId = "";
  let emailAddress = "";
  try {
    const note = JSON.parse(Buffer.from(push?.message?.data || "", "base64").toString("utf8"));
    historyId = String(note.historyId || "");
    emailAddress = String(note.emailAddress || "");
  } catch {}
  // Answered at once (Pub/Sub would retry a slow answer); the mail is read after.
  after(async () => {
    const ready = await mailReady().catch(() => ({}));
    // Without a model GetYourGuide's bookings are still read.
    if (!ready.gmail) return;
    // A mail read or archived: nothing to do.
    if (!(await newMailSince(historyId, emailAddress))) return;
    // Only the mailbox the mail came to.
    const key = await keyForAddress(emailAddress);
    await syncMail({ budgetMs: 40000, key }).catch((err) => console.error("[gmail push]", err?.message || err));
  });
  return new NextResponse(null, { status: 204 });
}
