import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { EntryError, CATEGORIES, MAX_CONTENT, MAX_PINNED } from "../../../lib/ai/knowledgeEntry.ts";
import { listEntries, saveEntry, setEntryStatus } from "../../../lib/ai/knowledgeStore.ts";

// Admin knowledge base for the AI assistant (admin panel → "AI ასისტენტი").
//   GET                                   all entries
//   POST { action: "save", entry }        create (as draft) or edit
//   POST { action: "status", id, status } draft / published / archived
// Entries are never deleted, only archived.

type AuthResult = { error?: string; status?: number; user?: { uid?: string; email?: string } };

async function admin(request: Request) {
  const auth = (await requireAdmin(request)) as AuthResult;
  if (auth.error) return { response: NextResponse.json({ error: auth.error }, { status: auth.status || 401 }) };
  return { actor: auth.user?.email || auth.user?.uid || "admin" };
}

function fail(err: unknown) {
  if (err instanceof EntryError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("[admin knowledge]", (err as Error)?.message || err);
  return NextResponse.json({ error: "server_error" }, { status: 500 });
}

export async function GET(request: Request) {
  const a = await admin(request);
  if (a.response) return a.response;
  try {
    return NextResponse.json({ entries: await listEntries(), categories: CATEGORIES, maxContent: MAX_CONTENT, maxPinned: MAX_PINNED });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request) {
  const a = await admin(request);
  if (a.response) return a.response;
  const body = (await request.json().catch(() => ({}))) as Record<string, any>;
  try {
    if (body.action === "save") return NextResponse.json({ entry: await saveEntry(body.entry || {}, a.actor) });
    if (body.action === "status") return NextResponse.json({ entry: await setEntryStatus(String(body.id || ""), body.status, a.actor) });
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}
