import { NextResponse } from "next/server";
import crypto from "crypto";
import { requireVerifiedUser } from "../../lib/server/adminAuth";
import { countAndCheck } from "../../lib/server/distributedRateLimit";
import { logSecurityEvent } from "../../lib/security";

export const runtime = "nodejs";

const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY = process.env.CLOUDINARY_API_KEY;
const API_SECRET = process.env.CLOUDINARY_API_SECRET;
const FOLDER = "georgia-trips/tours";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
// Community members add a photo to a post now and then. Per account, because
// the per-IP limit in proxy.js does not stop one account on many addresses.
const MEMBER_UPLOADS_PER_DAY = 40;
const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "jfif", "bmp"]);

function signParams(params) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${toSign}${API_SECRET}`).digest("hex");
}

export async function POST(request) {
  try {
    const auth = await requireVerifiedUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (auth.user.admin !== true) {
      const quota = await countAndCheck(`upload:user:${auth.user.uid}`, MEMBER_UPLOADS_PER_DAY, 86400);
      if (quota.limited) {
        logSecurityEvent("upload_user_limited", request);
        return NextResponse.json(
          { error: "დღის ლიმიტი ამოიწურა. სცადეთ ხვალ." },
          { status: 429, headers: { "Retry-After": String(quota.retryAfter) } }
        );
      }
    }

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > MAX_UPLOAD_BYTES + 1024 * 1024) {
      return NextResponse.json({ error: "ფოტოს ზომა აღემატება ლიმიტს (მაქს. 15 MB)" }, { status: 413 });
    }

    if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
      return NextResponse.json(
        { error: "Cloudinary credentials are not configured" },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "ფაილი ვერ მოიძებნა" }, { status: 400 });
    }

    const fileType = (file.type || "").toLowerCase();
    const fileName = (file.name || "").toLowerCase();
    const fileExt = fileName.split(".").pop();

    const isImageMime = fileType.startsWith("image/");
    const isImageExt = ALLOWED_IMAGE_EXTENSIONS.has(fileExt);

    if (!isImageMime && !isImageExt) {
      return NextResponse.json({ error: "გთხოვთ ატვირთოთ ვალიდური ფოტო (JPG, PNG, WEBP, AVIF, HEIC)" }, { status: 415 });
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "ფოტოს ზომა უნდა იყოს 15 MB-მდე" }, { status: 413 });
    }

    const timestamp = Math.round(Date.now() / 1000);
    const paramsToSign = { folder: FOLDER, timestamp };
    const signature = signParams(paramsToSign);

    // Multipart straight through: no base64 copy (+33% size) held in memory.
    const body = new FormData();
    body.set("file", file, file.name || "photo");
    body.set("api_key", API_KEY);
    body.set("timestamp", String(timestamp));
    body.set("folder", FOLDER);
    body.set("signature", signature);

    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      {
        method: "POST",
        body,
      }
    );

    const data = await uploadRes.json();
    if (!uploadRes.ok) {
      console.error("[Cloudinary]", data);
      // Cloudinary 4xx = the file itself was rejected (e.g. corrupt image);
      // 422 tells the client not to retry it. 5xx stays retryable.
      return NextResponse.json(
        { error: data?.error?.message || "ატვირთვა ვერ მოხერხდა" },
        { status: uploadRes.status < 500 ? 422 : 502 }
      );
    }

    const optimizedUrl = data.secure_url
      ? data.secure_url.replace("/upload/", "/upload/f_auto,q_auto/")
      : data.secure_url;

    return NextResponse.json({
      url: optimizedUrl,
      publicId: data.public_id,
      width: data.width,
      height: data.height,
    });
  } catch (err) {
    console.error("[Upload API]", err);
    return NextResponse.json({ error: "ატვირთვის შეცდომა" }, { status: 500 });
  }
}
