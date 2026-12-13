import { NextResponse } from "next/server";
import { resolveOwnerUserIdForSystemJob } from "@/lib/supabase/auth";
import { fetchUserWorkspaceServer } from "@/lib/supabase/db-helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  formatMorningBriefMessage,
  isTelegramConfigured,
  sendTelegramMessage,
} from "@/lib/telegram/bot";

/**
 * Vercel Cron Job — Runs daily at 23:30 UTC (06:30 WIB)
 * Sends today's recurring classes, events, and H-0..H-3 deadlines to Faiz's Telegram.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret && !cronSecret.includes("create-another")) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized cron" }, { status: 401 });
    }
  }

  if (!isTelegramConfigured()) {
    return NextResponse.json({ ok: false, reason: "Telegram not configured" });
  }

  const chatId = process.env.TELEGRAM_ALLOWED_USER_ID?.trim();
  if (!chatId || chatId === "123456789") {
    return NextResponse.json({ ok: false, reason: "TELEGRAM_ALLOWED_USER_ID missing" });
  }

  const admin = createSupabaseAdminClient();
  const ownerUserId = await resolveOwnerUserIdForSystemJob();
  if (!admin || !ownerUserId) {
    return NextResponse.json({ ok: false, reason: "Supabase owner unavailable" });
  }

  try {
    const ws = await fetchUserWorkspaceServer(admin, ownerUserId);
    const scheduleEntries = ws.entries.filter((e) => e.schedule);
    const message = formatMorningBriefMessage(scheduleEntries);

    await sendTelegramMessage({ chatId, text: message });
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    console.error("[Morning Brief Cron Error]", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Cron failed" },
      { status: 500 }
    );
  }
}
