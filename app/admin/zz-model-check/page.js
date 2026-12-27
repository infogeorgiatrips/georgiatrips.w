"use client";
import { useEffect, useState } from "react";
import { auth } from "../../lib/firebase";
import InboxManager from "../InboxManager";
import "../admin.css";
export default function Page() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    Object.defineProperty(auth, "currentUser", { configurable: true, get: () => ({ getIdToken: async () => "x" }) });
    const now = Date.now();
    const chat = { channel: "whatsapp", id: "447700900000", profileName: "Ann Test", lastMessageAt: now - 60000, lastText: "?", lastDirection: "in", lastIncomingAt: now - 60000, unread: 0, aiDraft: "Draft text", aiDraftAt: now, aiDraftModel: "gemini-3.6-flash" };
    const ai = (id, text, aiModel) => ({ id, direction: "out", source: "ai", type: "text", text, aiModel, timestamp: now - 300000, status: "read" });
    const messages = [ai("1", "Hello! The tour is 600 GEL.", "gemini-helium"), ai("2", "What date do you need?", "fixed:openai/gpt-oss-120b"), ai("3", "Hello!", "fixed"), ai("4", "Old message", ""), { id: "5", direction: "in", source: "customer", type: "text", text: "ok", timestamp: now - 60000 }];
    window.fetch = async (u) => Response.json(String(u).includes("conversation=") ? { messages } : { conversations: [chat], contacts: {}, imported: true, ai: { mode: "auto", channels: {}, ready: true } });
    setOk(true);
  }, []);
  return ok ? <InboxManager /> : null;
}
