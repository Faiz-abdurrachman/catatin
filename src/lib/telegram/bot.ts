/**
 * Serverless Telegram Bot API Client (Webhook-based, 100% Vercel-compatible)
 */

import { DAY_NAMES_ID } from "../constants";
import type { CatatinEntry, TriagePreviewItem } from "../types";
import { formatIDR, getWIBParts } from "../utils";

const TG_API_BASE = "https://api.telegram.org";

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || token.includes("your-telegram-bot-token")) {
    throw new Error("TELEGRAM_BOT_TOKEN belum dikonfigurasi.");
  }
  return token;
}

export function isTelegramConfigured(): boolean {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  return Boolean(token && !token.includes("your-telegram-bot-token"));
}

async function tgFetch<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = getBotToken();
  const res = await fetch(`${TG_API_BASE}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(`Telegram API ${method} gagal: ${json.description || res.statusText}`);
  }
  return json.result as T;
}

export async function sendTelegramMessage(params: {
  chatId: string | number;
  text: string;
  replyMarkup?: Record<string, unknown>;
  parseMode?: "HTML" | "Markdown";
}) {
  return tgFetch<{ message_id: number }>("sendMessage", {
    chat_id: params.chatId,
    text: params.text,
    parse_mode: params.parseMode || "HTML",
    reply_markup: params.replyMarkup,
    disable_web_page_preview: true,
  });
}

export async function editTelegramMessage(params: {
  chatId: string | number;
  messageId: number;
  text: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return tgFetch("editMessageText", {
    chat_id: params.chatId,
    message_id: params.messageId,
    text: params.text,
    parse_mode: "HTML",
    reply_markup: params.replyMarkup,
    disable_web_page_preview: true,
  });
}

export async function answerTelegramCallback(
  callbackQueryId: string,
  text: string
) {
  return tgFetch("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false,
  });
}

export async function registerTelegramWebhook(appUrl: string) {
  const cleanBase = appUrl.replace(/\/$/, "");
  const webhookUrl = `${cleanBase}/api/telegram/webhook`;
  const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || undefined;
  return tgFetch("setWebhook", {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ["message", "callback_query"],
  });
}

export async function downloadTelegramFile(fileId: string): Promise<{
  buffer: Buffer;
  filePath: string;
  mimeType: string;
}> {
  const token = getBotToken();
  const fileInfo = await tgFetch<{ file_path: string }>("getFile", {
    file_id: fileId,
  });

  const fileRes = await fetch(
    `${TG_API_BASE}/file/bot${token}/${fileInfo.file_path}`
  );
  if (!fileRes.ok) {
    throw new Error("Gagal mengunduh media dari Telegram.");
  }

  const arrayBuffer = await fileRes.arrayBuffer();
  const ext = fileInfo.file_path.split(".").pop()?.toLowerCase() || "";
  const mimeMap: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    oga: "audio/ogg",
    ogg: "audio/ogg",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
  };

  return {
    buffer: Buffer.from(arrayBuffer),
    filePath: fileInfo.file_path,
    mimeType: mimeMap[ext] || "application/octet-stream",
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatTelegramPreview(
  batchId: string,
  items: TriagePreviewItem[],
  appUrl?: string
): { text: string; replyMarkup: Record<string, unknown> } {
  const lines: string[] = [
    `<b>✨ Catatin Preview (${items.length} catatan ditemukan)</b>`,
    "",
  ];

  items.forEach((item, i) => {
    const catLabel = item.suggested_category
      ? `${item.suggested_category.name} (Usulan Baru)`
      : item.category_slug.toUpperCase();
    lines.push(`<b>${i + 1}. [${escapeHtml(catLabel)}]</b> ${escapeHtml(item.title)}`);
    if (item.finance) {
      const sign = item.finance.tx_type === "income" ? "+" : "-";
      lines.push(
        `   💰 ${sign}${formatIDR(item.finance.amount_idr)} · ${escapeHtml(item.finance.wallet_name)} · ${escapeHtml(item.finance.sub_category)}`
      );
    }
    if (item.gym && item.gym.exercises.length > 0) {
      const exStr = item.gym.exercises
        .map((e) => `${e.exercise_name} ${e.weight_kg}kg (${e.sets}x${e.reps})`)
        .join(", ");
      lines.push(`   🏋️ ${escapeHtml(exStr)}`);
    }
    if (item.schedule) {
      const loc = item.schedule.location ? ` · ${item.schedule.location}` : "";
      const jam = item.schedule.start_time ? ` · ${item.schedule.start_time}` : "";
      lines.push(`   📅 ${escapeHtml(item.schedule.schedule_kind)}${escapeHtml(jam)}${escapeHtml(loc)}`);
    }
    if (item.category_slug === "lomba") {
      const org = item.metadata?.organizer ? String(item.metadata.organizer) : "";
      const dl = item.metadata?.deadline || item.metadata?.event_date;
      const prize = item.metadata?.prize ? String(item.metadata.prize) : "";
      const metaBits = [
        org,
        dl ? `DL: ${String(dl)}` : "",
        prize ? `Hadiah: ${prize}` : "",
      ].filter(Boolean);
      if (metaBits.length > 0) {
        lines.push(`   🏆 ${escapeHtml(metaBits.join(" · "))}`);
      }
    }
    if (item.category_slug === "skills") {
      const topic = item.metadata?.topic ? String(item.metadata.topic) : "";
      const platform = item.metadata?.source_platform
        ? String(item.metadata.source_platform)
        : "";
      const metaBits = [topic, platform].filter(Boolean);
      if (metaBits.length > 0) {
        lines.push(`   💻 ${escapeHtml(metaBits.join(" · "))}`);
      }
    }
    lines.push("");
  });

  lines.push("Tap <b>Simpan Semua</b> kalau udah pas, atau edit di web:");

  const cleanAppUrl = (appUrl || process.env.NEXT_PUBLIC_APP_URL || "").replace(
    /\/$/,
    ""
  );

  const row1: Record<string, unknown>[] = [
    { text: "✅ Simpan Semua", callback_data: `commit:${batchId}` },
    { text: "🗑️ Batal", callback_data: `discard:${batchId}` },
  ];

  const keyboard: Record<string, unknown>[][] = [row1];
  if (cleanAppUrl && cleanAppUrl.startsWith("https://")) {
    keyboard.push([
      { text: "✏️ Edit di Web Catatin", url: `${cleanAppUrl}/inbox?batch=${batchId}` },
    ]);
  }

  return {
    text: lines.join("\n"),
    replyMarkup: { inline_keyboard: keyboard },
  };
}

export function formatMorningBriefMessage(scheduleEntries: CatatinEntry[]): string {
  const now = new Date();
  const wib = getWIBParts(now);
  const todayDayName = DAY_NAMES_ID[wib.dayOfWeek];

  const todayClasses = scheduleEntries
    .filter(
      (e) =>
        e.schedule?.schedule_kind === "recurring_class" &&
        e.schedule.day_of_week === wib.dayOfWeek
    )
    .sort((a, b) =>
      (a.schedule?.start_time || "99:99").localeCompare(
        b.schedule?.start_time || "99:99"
      )
    );

  const todayEvents = scheduleEntries.filter((e) => {
    if (e.schedule?.schedule_kind !== "one_time_event") return false;
    const target = e.schedule.due_at || e.occurred_at;
    return getWIBParts(target).dateKey === wib.dateKey;
  });

  const upcomingDeadlines = scheduleEntries
    .filter((e) => {
      if (e.schedule?.schedule_kind !== "deadline" || e.schedule.is_completed) {
        return false;
      }
      const dueMs = new Date(e.schedule.due_at || e.occurred_at).getTime();
      const diffDays = (dueMs - now.getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= -1 && diffDays <= 3;
    })
    .sort(
      (a, b) =>
        new Date(a.schedule?.due_at || a.occurred_at).getTime() -
        new Date(b.schedule?.due_at || b.occurred_at).getTime()
    );

  const lines: string[] = [
    `<b>☀️ Selamat Pagi Faiz! — ${todayDayName}, ${wib.dateKey}</b>`,
    "",
  ];

  if (todayClasses.length > 0) {
    lines.push("<b>📚 Jadwal Kuliah / Pelajaran Hari Ini:</b>");
    todayClasses.forEach((c) => {
      const jam = [c.schedule?.start_time, c.schedule?.end_time]
        .filter(Boolean)
        .join("-");
      const loc = c.schedule?.location ? ` · ${escapeHtml(c.schedule.location)}` : "";
      lines.push(`• <b>${escapeHtml(jam || "Jadwal")}</b> — ${escapeHtml(c.title)}${loc}`);
    });
    lines.push("");
  } else {
    lines.push("📚 <i>Tidak ada kelas rutin hari ini.</i>\n");
  }

  if (todayEvents.length > 0) {
    lines.push("<b>📌 Agenda / Perubahan Hari Ini:</b>");
    todayEvents.forEach((ev) => {
      const loc = ev.schedule?.location ? ` (${escapeHtml(ev.schedule.location)})` : "";
      lines.push(`• ${escapeHtml(ev.title)}${loc}`);
    });
    lines.push("");
  }

  if (upcomingDeadlines.length > 0) {
    lines.push("<b>⏰ Deadline Dekat (H-0 s/d H-3):</b>");
    upcomingDeadlines.forEach((d) => {
      const dueKey = getWIBParts(d.schedule?.due_at || d.occurred_at).dateKey;
      lines.push(`• <b>${escapeHtml(d.title)}</b> — jatuh tempo ${dueKey}`);
    });
    lines.push("");
  } else {
    lines.push("✅ <i>Tidak ada deadline mendesak dalam 3 hari ke depan.</i>");
  }

  return lines.join("\n");
}
