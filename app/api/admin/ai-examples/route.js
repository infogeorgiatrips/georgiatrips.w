import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { deleteExample, listExamples, saveExample } from "../../../lib/server/aiExamples";

// Model answers for the assistant (admin panel → "AI ასისტენტი").
//   GET                                  all of them
//   POST { action: "save", entry }       create or edit (status draft / approved)
//   POST { action: "delete", id }

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  try {
    return NextResponse.json({ items: await listExamples() });
  } catch (err) {
    console.error("[admin ai-examples]", err?.message || err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await requireAdmin(request);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  const body = await request.json().catch(() => ({}));
  try {
    if (body.action === "save") return NextResponse.json({ items: await saveExample(body.entry || {}) });
    if (body.action === "delete") return NextResponse.json({ items: await deleteExample(String(body.id || "")) });
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "server_error" }, { status: 400 });
  }
}
