import { NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { fetchUserWorkspaceServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  formatMorningBriefMessage,
  isTelegramConfigured,
  registerTelegramWebhook,
  sendTelegramMessage,
} from "@/lib/telegram/bot";
import type { CatatinEntry } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedOwner();
    if (auth.mode === "supabase" && !auth.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isTelegramConfigured()) {
      return NextResponse.json(
        {
          error:
            "TELEGRAM_BOT_TOKEN belum dipasang di Environment Variables (.env.local / Vercel).",
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const action = String(body.action || "register");

    if (action === "register") {
      const appUrl = String(
        body.appUrl || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
      ).trim();

      if (!appUrl.startsWith("https://")) {
        return NextResponse.json(
          {
            error:
              "Telegram Webhook wajib memakai URL HTTPS publik (misal https://catatin.vercel.app setelah deploy ke Vercel).",
          },
          { status: 400 }
        );
      }

      await registerTelegramWebhook(appUrl);
      return NextResponse.json({
        ok: true,
        message: `Webhook Telegram aktif di ${appUrl.replace(/\/$/, "")}/api/telegram/webhook`,
      });
    }

    if (action === "test_morning_brief") {
      const chatId = process.env.TELEGRAM_ALLOWED_USER_ID?.trim();
      if (!chatId || chatId === "123456789") {
        return NextResponse.json(
          { error: "TELEGRAM_ALLOWED_USER_ID belum diisi." },
          { status: 400 }
        );
      }

      let scheduleEntries: CatatinEntry[] = [];
      if (auth.mode === "supabase" && auth.user) {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          const ws = await fetchUserWorkspaceServer(supabase, auth.user.id);
          scheduleEntries = ws.entries.filter((e) => e.schedule);
        }
      }

      const text = formatMorningBriefMessage(scheduleEntries);
      await sendTelegramMessage({ chatId, text });
      return NextResponse.json({
        ok: true,
        message: "Ringkasan pagi berhasil dikirim ke Telegram kamu!",
      });
    }

    return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghubungi Telegram." },
      { status: 500 }
    );
  }
}
