import { NextResponse } from "next/server";
import {
  runMultimodalTriage,
  type TriageMediaBinary,
} from "@/lib/ai/triage";
import { CORE_CATEGORIES, DEFAULT_WALLETS } from "@/lib/constants";
import {
  enrichLinksFromText,
  type EnrichedLinkResult,
} from "@/lib/media/link-enricher";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { ensureUserSeededServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CaptureBatch, Category, RawMediaInput, Wallet } from "@/lib/types";
import { detectLocalSecretPatterns } from "@/lib/utils";

export const maxDuration = 60;

const MAX_TRIAGE_MEDIA = 4;

function extFromMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  return "jpg";
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedOwner();
    if (auth.mode === "supabase" && !auth.user) {
      return NextResponse.json(
        { error: auth.error || "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    let rawText = String(body.rawText || "").trim();
    let rawMedia = (
      Array.isArray(body.rawMedia) ? body.rawMedia : []
    ) as RawMediaInput[];
    const source = (body.source || "web") as "web" | "share_sheet";
    const shareBatchId =
      typeof body.shareBatchId === "string" && body.shareBatchId.trim()
        ? body.shareBatchId.trim()
        : null;

    let categories: Category[] = [];
    let wallets: Wallet[] = [];
    const mediaBinaries: TriageMediaBinary[] = [];
    const enrichedMedia: RawMediaInput[] = [];
    let batchId =
      shareBatchId ||
      `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (auth.mode === "supabase" && auth.user) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Supabase unavailable" },
          { status: 500 }
        );
      }

      // If triggered from Android Share Sheet with uploaded media, hydrate existing pending batch
      if (shareBatchId) {
        const { data: existingBatch } = await supabase
          .from("capture_batches")
          .select("*")
          .eq("id", shareBatchId)
          .eq("user_id", auth.user.id)
          .maybeSingle();

        if (existingBatch) {
          if (!rawText && typeof existingBatch.raw_text === "string") {
            rawText = existingBatch.raw_text.trim();
          }
          if (rawMedia.length === 0 && Array.isArray(existingBatch.raw_media)) {
            rawMedia = existingBatch.raw_media as RawMediaInput[];
          }
        }
      }

      if (!rawText && rawMedia.length === 0) {
        return NextResponse.json(
          { error: "Tulis catatan, rekam suara, atau upload foto terlebih dahulu." },
          { status: 400 }
        );
      }

      const seeded = await ensureUserSeededServer(supabase, auth.user.id);
      categories = seeded.categories;
      wallets = seeded.wallets;

      // 1. Fail-safe save raw batch BEFORE calling Gemini (reuse batch if shareBatchId already exists)
      if (!shareBatchId) {
        const { data: insertedBatch, error: batchErr } = await supabase
          .from("capture_batches")
          .insert({
            user_id: auth.user.id,
            source,
            raw_text: rawText,
            raw_media: rawMedia.map((m) => ({
              storage_path: m.storage_path,
              media_type: m.media_type,
              mime_type: m.mime_type,
              file_name: m.file_name,
            })),
            ai_preview_json: [],
            status: "pending",
          })
          .select("id")
          .single();

        if (batchErr || !insertedBatch) {
          return NextResponse.json(
            { error: batchErr?.message || "Gagal menyimpan antrean catatan." },
            { status: 500 }
          );
        }
        batchId = insertedBatch.id;
      }

      // 2. Download uploaded files from private Supabase Storage for Gemini multimodal inspection
      const finalRawMedia: RawMediaInput[] = [...rawMedia];
      for (const m of rawMedia.slice(0, MAX_TRIAGE_MEDIA)) {
        if (m.storage_path && !m.storage_path.startsWith("local/")) {
          const { data: blob } = await supabase.storage
            .from("catatin-media")
            .download(m.storage_path);
          if (blob) {
            const buf = Buffer.from(await blob.arrayBuffer());
            mediaBinaries.push({
              mimeType: m.mime_type || blob.type || "application/octet-stream",
              base64: buf.toString("base64"),
              mediaType: m.media_type,
              fileName: m.file_name,
            });
          }
        }
      }

      // 3. Server-side SSRF-safe Social Link Enricher (skip if secret patterns detected)
      let enriched: EnrichedLinkResult | null = null;
      if (
        rawText &&
        /https?:\/\//i.test(rawText) &&
        !detectLocalSecretPatterns(rawText).hasSecret
      ) {
        try {
          enriched = await enrichLinksFromText(rawText);
        } catch (enrichErr) {
          console.warn("[Link Enricher Warning]", enrichErr);
        }
      }

      // 4. Upload downloaded poster images to private catatin-media bucket & feed into Gemini OCR
      if (enriched && enriched.images.length > 0) {
        for (const img of enriched.images) {
          if (mediaBinaries.length >= MAX_TRIAGE_MEDIA) break;
          const rand = Math.random().toString(36).slice(2, 7);
          const ext = extFromMime(img.mimeType);
          const storagePath = `${auth.user.id}/images/link-${Date.now()}-${rand}.${ext}`;

          const { error: uploadErr } = await supabase.storage
            .from("catatin-media")
            .upload(storagePath, img.buffer, {
              contentType: img.mimeType,
            });

          if (!uploadErr) {
            const mediaEntry: RawMediaInput = {
              storage_path: storagePath,
              media_type: "image",
              mime_type: img.mimeType,
              file_name: img.fileName,
            };
            finalRawMedia.push(mediaEntry);
            enrichedMedia.push(mediaEntry);
            mediaBinaries.push({
              mimeType: img.mimeType,
              base64: img.buffer.toString("base64"),
              mediaType: "image",
              fileName: img.fileName,
            });
          }
        }
      }

      // 5. Run Gemini 2.5 Flash multimodal triage (with enriched link context & poster OCR)
      const triageResult = await runMultimodalTriage({
        rawText,
        enrichedContext: enriched?.contextText || undefined,
        mediaBinaries,
        categories,
        wallets,
      });

      const persistedRawMedia = finalRawMedia.map((m) => ({
        storage_path: m.storage_path,
        media_type: m.media_type,
        mime_type: m.mime_type,
        file_name: m.file_name,
      }));

      await supabase
        .from("capture_batches")
        .update({
          raw_media: persistedRawMedia,
          ai_preview_json: triageResult.items,
          updated_at: new Date().toISOString(),
        })
        .eq("id", batchId)
        .eq("user_id", auth.user.id);

      // Sign media URLs so PreviewStagingModal can render attached posters immediately
      const pathsToSign = finalRawMedia
        .filter((m) => !m.url && m.storage_path && !m.storage_path.startsWith("local/"))
        .map((m) => m.storage_path);
      const signedMap = new Map<string, string>();
      if (pathsToSign.length > 0) {
        const { data: signedList } = await supabase.storage
          .from("catatin-media")
          .createSignedUrls(pathsToSign, 3600);
        for (const s of signedList || []) {
          if (s.path && s.signedUrl) signedMap.set(s.path, s.signedUrl);
        }
      }

      const clientRawMedia: RawMediaInput[] = finalRawMedia.map((m) => ({
        ...m,
        url: m.url || signedMap.get(m.storage_path),
      }));
      const clientEnrichedMedia: RawMediaInput[] = enrichedMedia.map((m) => ({
        ...m,
        url: signedMap.get(m.storage_path),
      }));

      const batch: CaptureBatch = {
        id: batchId,
        user_id: auth.user.id,
        source,
        raw_text: rawText,
        raw_media: clientRawMedia,
        ai_preview_json: triageResult.items,
        status: "pending",
        created_at: new Date().toISOString(),
      };

      return NextResponse.json({
        batch,
        enrichedMedia: clientEnrichedMedia,
        engine: triageResult.engine,
        warning: triageResult.warning,
      });
    }

    // Local preview mode (uses live categories/wallets from client + base64 inline media)
    if (!rawText && rawMedia.length === 0) {
      return NextResponse.json(
        { error: "Tulis catatan, rekam suara, atau upload foto terlebih dahulu." },
        { status: 400 }
      );
    }

    categories =
      Array.isArray(body.categories) && body.categories.length > 0
        ? (body.categories as Category[])
        : CORE_CATEGORIES.map((c, i) => ({ ...c, id: `cat-${i}` }));
    wallets =
      Array.isArray(body.wallets) && body.wallets.length > 0
        ? (body.wallets as Wallet[])
        : DEFAULT_WALLETS.map((w, i) => ({ ...w, id: `w-${i}` }));

    const finalRawMedia: RawMediaInput[] = [...rawMedia];
    for (const m of rawMedia.slice(0, MAX_TRIAGE_MEDIA)) {
      if (m.base64_data) {
        mediaBinaries.push({
          mimeType: m.mime_type,
          base64: m.base64_data,
          mediaType: m.media_type,
          fileName: m.file_name,
        });
      }
    }

    let enriched: EnrichedLinkResult | null = null;
    if (
      rawText &&
      /https?:\/\//i.test(rawText) &&
      !detectLocalSecretPatterns(rawText).hasSecret
    ) {
      try {
        enriched = await enrichLinksFromText(rawText);
      } catch (enrichErr) {
        console.warn("[Link Enricher Warning]", enrichErr);
      }
    }

    if (enriched && enriched.images.length > 0) {
      for (const img of enriched.images) {
        if (mediaBinaries.length >= MAX_TRIAGE_MEDIA) break;
        const b64 = img.buffer.toString("base64");
        const localEntry: RawMediaInput = {
          storage_path: `local/link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${extFromMime(img.mimeType)}`,
          url: `data:${img.mimeType};base64,${b64}`,
          media_type: "image",
          mime_type: img.mimeType,
          file_name: img.fileName,
        };
        finalRawMedia.push(localEntry);
        enrichedMedia.push(localEntry);
        mediaBinaries.push({
          mimeType: img.mimeType,
          base64: b64,
          mediaType: "image",
          fileName: img.fileName,
        });
      }
    }

    const triageResult = await runMultimodalTriage({
      rawText,
      enrichedContext: enriched?.contextText || undefined,
      mediaBinaries,
      categories,
      wallets,
    });

    const batch: CaptureBatch = {
      id: batchId,
      source,
      raw_text: rawText,
      raw_media: finalRawMedia,
      ai_preview_json: triageResult.items,
      status: "pending",
      created_at: new Date().toISOString(),
    };

    return NextResponse.json({
      batch,
      enrichedMedia,
      engine: triageResult.engine,
      warning: triageResult.warning,
    });
  } catch (err) {
    console.error("[API /api/triage Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses triage AI." },
      { status: 500 }
    );
  }
}
