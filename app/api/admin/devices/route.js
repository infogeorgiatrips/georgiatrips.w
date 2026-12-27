import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { registerDevice, removeDevices, validToken } from "../../../lib/server/pushDevices";

// The team's Android app: which phones get instant notifications.
//   POST { action: "register", token }     this phone, for the signed-in admin
//   POST { action: "unregister", token }   signed out on this phone
export const dynamic = "force-dynamic";

export async function POST(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });

  const { action, token } = await request.json().catch(() => ({}));
  if (!validToken(token)) return NextResponse.json({ error: "invalid_token" }, { status: 400 });
  try {
    if (action === "register") await registerDevice(token, { uid: admin.user.uid, email: admin.user.email });
    else if (action === "unregister") await removeDevices([token]);
    else return NextResponse.json({ error: "unknown_action" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin devices]", err?.message || err);
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
}
