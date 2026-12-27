import { downloadMedia } from "../../../lib/server/whatsapp";
import { validMediaUrl } from "../../../lib/server/carPhotos";

// A photo the manager sent us on WhatsApp, for Meta to fetch when it is passed
// on to a customer in Messenger or Instagram. Only with the signature
// carPhotos.js puts in the address, for one hour.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  if (!validMediaUrl(params)) return new Response("Forbidden", { status: 403 });
  try {
    const file = await downloadMedia(params.id);
    return new Response(file, { headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" } });
  } catch (err) {
    console.error("[whatsapp photo]", err?.message || err);
    return new Response("Not available", { status: 502 });
  }
}
