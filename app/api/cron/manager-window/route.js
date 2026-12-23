import { NextResponse } from "next/server";
import { keepManagerWindowOpen } from "../../../lib/server/tourRequests";
import { LEARNING, answerPending, learnPending } from "../../../lib/server/inboxAi";
import { autoLearnChats } from "../../../lib/server/chatLearning";
import { mailReady, syncMail } from "../../../lib/server/mailReader";
import { restoreBackups } from "../../../lib/server/bookingBackup";
import { hasCronSecret as authorized, openCronRunAllowed } from "../../../lib/server/cronGuard";

// Keeps the tour-request manager's WhatsApp window open (tourRequests.js).
// Called every 30 minutes by .github/workflows/manager-window.yml and after
// every Meta webhook. The window part is open to anyone: it only ever sends
// the one note that is due, so calling it more often changes nothing.
// With "Authorization: Bearer <CRON_SECRET>" the same call also lets the inbox
// assistant read the replies the team wrote since last time (inboxAi.js
// learnPending), summarizes new e-mails and moves bookings waiting in the
// backup to Firestore (bookingBackup.js). Most of that spends Gemini requests, so
// an unauthorized caller cannot use up the quota. Without the secret the window
// part runs at most once a minute for the whole site (cronGuard.js).
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request) {
  const started = Date.now();
  if (!authorized(request) && !(await openCronRunAllowed("manager-window", 60))) {
    return NextResponse.json({ skipped: "throttled" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const result = await keepManagerWindowOpen();
    if (!authorized(request)) return NextResponse.json({ ...result, ai: "skipped: needs CRON_SECRET" });
    // Bookings taken while Firestore was unavailable move there now.
    const bookings = await restoreBackups().catch((err) => {
      console.error("[manager window] booking backup:", err?.message || err);
      return { error: true };
    });
    // Customers who wrote while no model worked get their answer first.
    const waiting = await answerPending().catch((err) => {
      console.error("[manager window] waiting chats:", err?.message || err);
      return { error: true };
    });
    const learned = LEARNING
      ? await learnPending()
          .then((ai) => ai.run)
          .catch((err) => {
            console.error("[manager window] learning:", err?.message || err);
            return { error: true };
          })
      : null;
    // New e-mails are read and summarized on the same schedule (mailReader.js).
    // The team's new replies → knowledge-base entries (chatLearning.js).
    const chatLearned =
      Date.now() - started < 30000
        ? await autoLearnChats({ budgetMs: 35000 }).catch((err) => {
            console.error("[manager window] chat learning:", err?.message || err);
            return { error: true };
          })
        : null;
    const ready = await mailReady().catch(() => ({}));
    const mail =
      ready.gmail && ready.gemini && Date.now() - started < 40000
        ? await syncMail({ budgetMs: 30000 })
            .then(({ added, remaining }) => ({ added, remaining }))
            .catch((err) => {
              console.error("[manager window] mail:", err?.message || err);
              return { error: true };
            })
        : null;
    return NextResponse.json({ ...result, bookings, waiting, learned, chatLearned, mail });
  } catch (err) {
    console.error("[manager window]", err?.message || err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
