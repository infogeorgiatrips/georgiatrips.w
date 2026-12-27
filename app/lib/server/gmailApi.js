// Gmail API access shared by the mail reader (mailReader.js) and the inbox
// assistant (inboxAi.js), which answers customers' e-mails in their thread.
//
// Several Gmail mailboxes can be connected. Each has its own entry in Neon
// (inbox_config): "mail" for the first one, "mail:<address>" for each one
// added later (listed in "mail_accounts"). The entry keeps the refresh token,
// the address, the Gmail push state and the sync state. GMAIL_REFRESH_TOKEN
// in the environment wins for the first one. Tokens never leave the server.

import { randomUUID } from "node:crypto";
import { getConfig, getConversation, saveMessages, setConfig } from "./inboxStore";

export const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
export const READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const MAX_TEXT = 8000;

// Google refresh tokens start with "1//"; anything else in the environment
// (a placeholder such as "KEY=VALUE" left by a copied .env) is ignored.
export const envToken = () => (/^1\/\//.test(process.env.GMAIL_REFRESH_TOKEN || "") ? process.env.GMAIL_REFRESH_TOKEN : "");
export const PRIMARY = "mail";
export const storedToken = async (key = PRIMARY) => (key === PRIMARY && envToken()) || (await getConfig(key))?.refreshToken || "";

// Config keys of all mailboxes, the first one first.
export async function accountKeys() {
  const extra = (await getConfig("mail_accounts"))?.keys || [];
  return [PRIMARY, ...extra.filter((k) => k && k !== PRIMARY)];
}

// The mailbox an address belongs to (the first one when unknown).
export async function keyForAddress(address) {
  const wanted = String(address || "").trim().toLowerCase();
  if (wanted) {
    for (const key of await accountKeys()) {
      if (String((await getConfig(key))?.email || "").toLowerCase() === wanted) return key;
    }
  }
  return PRIMARY;
}

export async function tokenRequest(params) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params }),
    signal: AbortSignal.timeout(10000),
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

// One access token per hour and mailbox is enough; kept per function instance.
const cached = new Map();
export async function accessToken(key = PRIMARY) {
  const hit = cached.get(key);
  if (hit && Date.now() < hit.until) return hit.token;
  const { ok, status, data } = await tokenRequest({ refresh_token: await storedToken(key), grant_type: "refresh_token" });
  if (!ok || !data.access_token) {
    // invalid_grant: the token was revoked or expired (an OAuth app left in
    // "Testing" loses its tokens after 7 days, and a token of another OAuth
    // client never works). A dead token kept in Neon is forgotten, so the
    // panel offers "Gmail-ის დაკავშირება" again.
    if ((data.error === "invalid_grant" || data.error === "unauthorized_client") && !(key === PRIMARY && envToken())) {
      await setConfig(key, { refreshToken: "", canSend: false }).catch(() => {});
    }
    throw new Error(
      data.error === "invalid_grant"
        ? "Gmail-ის წვდომას ვადა გაუვიდა ან გაუქმდა — თავიდან დააჭირეთ „Gmail-ის დაკავშირებას“."
        : `Gmail-ის ავტორიზაცია ვერ მოხერხდა: ${data.error || status} ${data.error_description || ""}`.trim()
    );
  }
  cached.set(key, { token: data.access_token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 5 * 60 * 1000 });
  return data.access_token;
}

export function forgetAccessToken(key) {
  if (key) cached.delete(key);
  else cached.clear();
}

export async function gmail(token, path, { method = "GET", body } = {}) {
  const res = await fetch(`${GMAIL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error?.message || `HTTP ${res.status}`;
    throw new Error(
      /has not been used|is disabled/i.test(message)
        ? "Gmail API არ არის ჩართული Google Cloud-ის პროექტში (APIs & Services → Library → Gmail API → Enable)."
        : res.status === 403 && /insufficient|scope|permission/i.test(message)
          ? "Gmail-ს გაგზავნის უფლება არ აქვს — ადმინ პანელში „მეილები“ თავიდან დააჭირეთ „Gmail-ის დაკავშირებას“."
          : `Gmail: ${message}`
    );
  }
  return data;
}

// ── Sending a reply in the customer's thread ─────────────────────────

// RFC 2047 for a header with non-ASCII text (Georgian, Cyrillic subjects).
const encodeHeader = (value) => (/^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`);
const clean = (value) => String(value || "").replace(/[\r\n]+/g, " ").trim();
const wrap76 = (b64) => b64.replace(/.{76}/g, "$&\r\n");

export function replySubject(subject) {
  const s = clean(subject) || "Georgia Trips";
  return /^(re|aw|ответ|отв)\s*:/i.test(s) ? s : `Re: ${s}`;
}

// The body of an e-mail with attached files (File objects).
async function withFiles(textPart, files) {
  const boundary = `gt-${randomUUID()}`;
  const parts = await Promise.all(
    files.map(async (f, i) => {
      const name = `photo-${i + 1}.${f.type === "image/png" ? "png" : "jpg"}`;
      const data = wrap76(Buffer.from(await f.arrayBuffer()).toString("base64"));
      return `Content-Type: ${clean(f.type) || "image/jpeg"}; name="${name}"\r\nContent-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${data}`;
    })
  );
  const body = [textPart, ...parts].map((p) => `--${boundary}\r\n${p}\r\n`).join("");
  return `Content-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n${body}--${boundary}--`;
}

// Sends `text` to the customer's e-mail chat `to` (their address), in the
// Gmail thread they last wrote in, and stores it in the inbox like the other
// channels' replies. `files`: photos to attach. `source`: "ai" for the assistant, "site" for the admin.
export async function sendEmail({ to, text, source = "site", files = [] }) {
  const address = String(to || "").trim().toLowerCase();
  const body = String(text || "").trim();
  if (!address || !body) throw Object.assign(new Error("მიმღები ან ტექსტი ცარიელია."), { status: 400 });
  if (body.length > MAX_TEXT) throw Object.assign(new Error(`ტექსტი ძალიან გრძელია (მაქს. ${MAX_TEXT} სიმბოლო).`), { status: 400 });

  const conversation = await getConversation("email", address);
  if (!conversation) throw Object.assign(new Error("ეს მეილის ჩატი აღარ არის."), { status: 404 });
  const meta = conversation.emailMeta || {};
  // Answered from the mailbox the customer last wrote to.
  const key = await keyForAddress(meta.account);
  const account = (await getConfig(key))?.email || "";

  const references = [meta.references, meta.messageId].filter(Boolean).join(" ").split(/\s+/).slice(-10).join(" ");
  const headers = [
    account ? `From: ${encodeHeader("Georgia Trips")} <${account}>` : "",
    `To: ${clean(address)}`,
    `Subject: ${encodeHeader(replySubject(meta.subject))}`,
    meta.messageId ? `In-Reply-To: ${clean(meta.messageId)}` : "",
    references ? `References: ${clean(references)}` : "",
    "MIME-Version: 1.0",
  ].filter(Boolean);
  const textPart = `Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(Buffer.from(body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64"))}`;
  const raw = `${headers.join("\r\n")}\r\n${files.length ? await withFiles(textPart, files) : textPart}`;

  const token = await accessToken(key);
  const sent = await gmail(token, "/messages/send", {
    method: "POST",
    body: { raw: Buffer.from(raw, "utf8").toString("base64url"), ...(meta.threadId ? { threadId: meta.threadId } : {}) },
  });
  const record = { id: sent.id, direction: "out", source, text: files.length ? `${body}\n\n📷 ფოტო × ${files.length}` : body, timestamp: Date.now(), status: "sent" };
  if (record.id) await saveMessages("email", [{ conversationId: address, record }]);
  return record;
}
