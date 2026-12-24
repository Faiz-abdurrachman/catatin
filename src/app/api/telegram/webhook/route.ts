import { NextResponse } from "next/server";
import { runAskCatatin } from "@/lib/ai/ask";
import { runMultimodalTriage, type TriageMediaBinary } from "@/lib/ai/triage";
import {
  enrichLinksFromText,
  type EnrichedLinkResult,
} from "@/lib/media/link-enricher";
import { resolveOwnerUserIdForSystemJob } from "@/lib/supabase/auth";
import {
  commitPreviewItemsServer,
  ensureUserSeededServer,
  fetchUserWorkspaceServer,
} from "@/lib/supabase/db-helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  answerTelegramCallback,
  downloadTelegramFile,
  editTelegramMessage,
  formatMorningBriefMessage,
  formatTelegramPreview,
  sendTelegramMessage,
} from "@/lib/telegram/bot";
import type { RawMediaInput, TriagePreviewItem } from "@/lib/types";
import { detectLocalSecretPatterns } from "@/lib/utils";

export const maxDuration = 60;

interface TelegramPhotoSize {
  file_id: string;
  file_size?: number;
}

interface TelegramUpdate {
  message?: {
    message_id: number;
    from?: { id: number; first_name?: string };
    chat: { id: number };
    text?: string;
    caption?: string;
    voice?: { file_id: string; mime_type?: string };
    audio?: { file_id: string; mime_type?: string; file_name?: string };
    photo?: TelegramPhotoSize[];
  };
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: { message_id: number; chat: { id: number } };
  };
}

function isAuthorizedTelegramSender(userId?: number): boolean {
  const allowed = process.env.TELEGRAM_ALLOWED_USER_ID?.trim();
  if (!allowed || allowed === "123456789") return false;
  return Boolean(userId && String(userId) === allowed);
}

export async function POST(request: Request) {
  try {
    // 1. Verify webhook secret token if configured
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (expectedSecret && !expectedSecret.includes("create-a-random")) {
      const provided = request.headers.get("x-telegram-bot-api-secret-token");
      if (provided !== expectedSecret) {
        return NextResponse.json({ error: "Invalid secret token" }, { status: 403 });
      }
    }

    const update = (await request.json()) as TelegramUpdate;
    const admin = createSupabaseAdminClient();
    const ownerUserId = await resolveOwnerUserIdForSystemJob();

    if (!admin || !ownerUserId) {
      return NextResponse.json({ ok: true, note: "Supabase owner not initialized yet" });
    }

    // 2. Handle Inline Keyboard Callbacks ([Simpan Semua] / [Batal])
    if (update.callback_query) {
      const cb = update.callback_query;
      if (!isAuthorizedTelegramSender(cb.from?.id)) {
        await answerTelegramCallback(cb.id, "Akses ditolak.");
        return NextResponse.json({ ok: true });
      }

      const [action, batchId] = (cb.data || "").split(":");
      const chatId = cb.message?.chat.id;
      const messageId = cb.message?.message_id;

      if (!batchId || !chatId || !messageId) {
        await answerTelegramCallback(cb.id, "Data tidak valid.");
        return NextResponse.json({ ok: true });
      }

      const { data: batch } = await admin
        .from("capture_batches")
        .select("*")
        .eq("id", batchId)
        .eq("user_id", ownerUserId)
        .maybeSingle();

      if (!batch) {
        await answerTelegramCallback(cb.id, "Draft tidak ditemukan.");
        return NextResponse.json({ ok: true });
      }

      if (action === "discard") {
        await admin
          .from("capture_batches")
          .update({ status: "discarded", updated_at: new Date().toISOString() })
          .eq("id", batchId);
        await answerTelegramCallback(cb.id, "Draft dibatalkan.");
        await editTelegramMessage({
          chatId,
          messageId,
          text: "🗑️ <i>Draft catatan ini dibatalkan.</i>",
        });
        return NextResponse.json({ ok: true });
      }

      if (action === "commit") {
        if (batch.status === "committed") {
          await answerTelegramCallback(cb.id, "Sudah disimpan sebelumnya.");
          return NextResponse.json({ ok: true });
        }

        const items = (batch.ai_preview_json || []) as TriagePreviewItem[];
        const rawMedia = (batch.raw_media || []) as RawMediaInput[];

        const result = await commitPreviewItemsServer({
          supabase: admin,
          userId: ownerUserId,
          batchId,
          items,
          rawMedia,
        });

        await answerTelegramCallback(
          cb.id,
          `Tersimpan ${result.committedCount} catatan!`
        );

        const prLine =
          result.newPrNames.length > 0
            ? `\n🏆 <b>NEW PR:</b> ${result.newPrNames.join(", ")}`
            : "";
        const catLine =
          result.createdCategories.length > 0
            ? `\n✨ Kategori baru dibuat: ${result.createdCategories.map((c) => c.name).join(", ")}`
            : "";

        await editTelegramMessage({
          chatId,
          messageId,
          text: `✅ <b>Berhasil disimpan (${result.committedCount} catatan)!</b>${prLine}${catLine}\n\nCek & kelola di web Catatin kapan saja.`,
        });
        return NextResponse.json({ ok: true });
      }

      return NextResponse.json({ ok: true });
    }

    // 3. Handle Incoming Messages (Text, Voice Note, Photo)
    const msg = update.message;
    if (!msg) return NextResponse.json({ ok: true });

    if (!isAuthorizedTelegramSender(msg.from?.id)) {
      return NextResponse.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const text = (msg.text || msg.caption || "").trim();

    // Quick slash commands
    if (text === "/start" || text === "/help") {
      await sendTelegramMessage({
        chatId,
        text: [
          "<b>👋 Halo Faiz! Ini Bot Pribadi Catatin.</b>",
          "",
          "Langsung kirim apa aja di sini (boleh campur aduk!):",
          "• ✍️ Teks bebas (jajan, gym, jadwal, ide, materi)",
          "• 🎙️ Voice Note — otomatis ditranskrip & dipilah",
          "• 📸 Foto struk / papan tulis / screenshot jadwal",
          "",
          "<b>Command Cepat:</b>",
          "• <code>/jadwal</code> — Lihat jadwal kuliah & deadline hari ini",
          "• <code>/tanya pertanyaan</code> — Tanya catatan kamu (kecuali Brankas)",
          "",
          "🔒 <i>Jangan kirim password/PIN ke Telegram — simpan langsung di tab Brankas web Catatin.</i>",
        ].join("\n"),
      });
      return NextResponse.json({ ok: true });
    }

    if (text === "/jadwal") {
      const ws = await fetchUserWorkspaceServer(admin, ownerUserId);
      const scheduleEntries = ws.entries.filter((e) => e.schedule);
      await sendTelegramMessage({
        chatId,
        text: formatMorningBriefMessage(scheduleEntries),
      });
      return NextResponse.json({ ok: true });
    }

    if (text.startsWith("/tanya ")) {
      const question = text.slice(7).trim();
      const ws = await fetchUserWorkspaceServer(admin, ownerUserId);
      const ans = await runAskCatatin(question, {
        categories: ws.categories,
        entries: ws.entries,
      });
      await sendTelegramMessage({
        chatId,
        text: `<b>🧠 Tanya Catatin</b>\n\n${ans.answer.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}`,
      });
      return NextResponse.json({ ok: true });
    }

    // Secret guard — block accidental password dumps via Telegram before hitting AI!
    const secretCheck = detectLocalSecretPatterns(text);
    if (secretCheck.hasSecret) {
      await sendTelegramMessage({
        chatId,
        text: `⚠️ <b>Diblokir demi keamanan!</b>\n${secretCheck.reasons.join("\n")}\n\nSimpan password/PIN langsung di tab <b>Brankas</b> web Catatin (terenkripsi E2E di browser, tidak pernah lewat Telegram/AI).`,
      });
      return NextResponse.json({ ok: true });
    }

    const rawMedia: RawMediaInput[] = [];
    const mediaBinaries: TriageMediaBinary[] = [];

    // Download & store Voice Note or Audio
    const audioObj = msg.voice || msg.audio;
    if (audioObj?.file_id) {
      const downloaded = await downloadTelegramFile(audioObj.file_id);
      const mime = msg.voice?.mime_type || msg.audio?.mime_type || downloaded.mimeType;
      const ext = downloaded.filePath.split(".").pop() || "ogg";
      const storagePath = `${ownerUserId}/audios/tg-${Date.now()}.${ext}`;
      await admin.storage.from("catatin-media").upload(storagePath, downloaded.buffer, {
        contentType: mime,
      });
      rawMedia.push({
        storage_path: storagePath,
        media_type: "audio",
        mime_type: mime,
        file_name: msg.audio?.file_name || `voice-${Date.now()}.${ext}`,
      });
      mediaBinaries.push({
        mimeType: mime,
        base64: downloaded.buffer.toString("base64"),
        mediaType: "audio",
        fileName: `voice.${ext}`,
      });
    }

    // Download & store highest-res Photo
    if (msg.photo && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1];
      const downloaded = await downloadTelegramFile(largest.file_id);
      const storagePath = `${ownerUserId}/images/tg-${Date.now()}.jpg`;
      await admin.storage.from("catatin-media").upload(storagePath, downloaded.buffer, {
        contentType: "image/jpeg",
      });
      rawMedia.push({
        storage_path: storagePath,
        media_type: "image",
        mime_type: "image/jpeg",
        file_name: `photo-${Date.now()}.jpg`,
      });
      mediaBinaries.push({
        mimeType: "image/jpeg",
        base64: downloaded.buffer.toString("base64"),
        mediaType: "image",
        fileName: "photo.jpg",
      });
    }

    if (!text && mediaBinaries.length === 0) {
      return NextResponse.json({ ok: true });
    }

    // Server-side SSRF-safe link enrichment (non-fatal if timeout or blocked)
    let enriched: EnrichedLinkResult | null = null;
    if (text && /https?:\/\//i.test(text)) {
      try {
        enriched = await enrichLinksFromText(text);
        if (enriched.images.length > 0) {
          for (const img of enriched.images) {
            if (mediaBinaries.length >= 4) break;
            const rand = Math.random().toString(36).slice(2, 7);
            const ext = img.mimeType.includes("png")
              ? "png"
              : img.mimeType.includes("webp")
                ? "webp"
                : "jpg";
            const storagePath = `${ownerUserId}/images/link-${Date.now()}-${rand}.${ext}`;
            const { error: uploadErr } = await admin.storage
              .from("catatin-media")
              .upload(storagePath, img.buffer, {
                contentType: img.mimeType,
              });
            if (!uploadErr) {
              rawMedia.push({
                storage_path: storagePath,
                media_type: "image",
                mime_type: img.mimeType,
                file_name: img.fileName,
              });
              mediaBinaries.push({
                mimeType: img.mimeType,
                base64: img.buffer.toString("base64"),
                mediaType: "image",
                fileName: img.fileName,
              });
            }
          }
        }
      } catch (enrichErr) {
        console.warn("[Telegram Link Enricher Warning]", enrichErr);
      }
    }

    const { categories, wallets } = await ensureUserSeededServer(admin, ownerUserId);

    // Fail-safe capture batch insert
    const { data: batchRow } = await admin
      .from("capture_batches")
      .insert({
        user_id: ownerUserId,
        source: "telegram",
        raw_text: text,
        raw_media: rawMedia,
        ai_preview_json: [],
        status: "pending",
        telegram_chat_id: String(chatId),
        telegram_message_id: String(msg.message_id),
      })
      .select("id")
      .single();

    const batchId = batchRow?.id as string;

    // Run Gemini multimodal triage
    const triage = await runMultimodalTriage({
      rawText: text,
      enrichedContext: enriched?.contextText || undefined,
      mediaBinaries,
      categories,
      wallets,
    });

    await admin
      .from("capture_batches")
      .update({
        ai_preview_json: triage.items,
        updated_at: new Date().toISOString(),
      })
      .eq("id", batchId);

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const preview = formatTelegramPreview(batchId, triage.items, appUrl);

    await sendTelegramMessage({
      chatId,
      text: preview.text,
      replyMarkup: preview.replyMarkup,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Telegram Webhook Error]", err);
    return NextResponse.json({ ok: true }); // Always return 200 to Telegram so it doesn't retry storm
  }
}
