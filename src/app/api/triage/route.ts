import { NextResponse } from "next/server";
import {
  runMultimodalTriage,
  type TriageMediaBinary,
} from "@/lib/ai/triage";
import { CORE_CATEGORIES, DEFAULT_WALLETS } from "@/lib/constants";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { ensureUserSeededServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CaptureBatch, Category, RawMediaInput, Wallet } from "@/lib/types";

export const maxDuration = 60;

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
    const rawText = String(body.rawText || "").trim();
    const rawMedia = (Array.isArray(body.rawMedia) ? body.rawMedia : []) as RawMediaInput[];
    const source = (body.source || "web") as "web" | "share_sheet";

    if (!rawText && rawMedia.length === 0) {
      return NextResponse.json(
        { error: "Tulis catatan, rekam suara, atau upload foto terlebih dahulu." },
        { status: 400 }
      );
    }

    let categories: Category[] = [];
    let wallets: Wallet[] = [];
    const mediaBinaries: TriageMediaBinary[] = [];
    let batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (auth.mode === "supabase" && auth.user) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Supabase unavailable" },
          { status: 500 }
        );
      }

      const seeded = await ensureUserSeededServer(supabase, auth.user.id);
      categories = seeded.categories;
      wallets = seeded.wallets;

      // 1. Fail-safe save raw batch BEFORE calling Gemini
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

      // 2. Download uploaded files from private Supabase Storage for Gemini multimodal inspection
      for (const m of rawMedia.slice(0, 4)) {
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

      // 3. Run Gemini 2.5 Flash multimodal triage
      const triageResult = await runMultimodalTriage({
        rawText,
        mediaBinaries,
        categories,
        wallets,
      });

      await supabase
        .from("capture_batches")
        .update({
          ai_preview_json: triageResult.items,
          updated_at: new Date().toISOString(),
        })
        .eq("id", batchId)
        .eq("user_id", auth.user.id);

      const batch: CaptureBatch = {
        id: batchId,
        user_id: auth.user.id,
        source,
        raw_text: rawText,
        raw_media: rawMedia,
        ai_preview_json: triageResult.items,
        status: "pending",
        created_at: new Date().toISOString(),
      };

      return NextResponse.json({
        batch,
        engine: triageResult.engine,
        warning: triageResult.warning,
      });
    }

    // Local preview mode (uses live categories/wallets from client + base64 inline media)
    categories =
      Array.isArray(body.categories) && body.categories.length > 0
        ? (body.categories as Category[])
        : CORE_CATEGORIES.map((c, i) => ({ ...c, id: `cat-${i}` }));
    wallets =
      Array.isArray(body.wallets) && body.wallets.length > 0
        ? (body.wallets as Wallet[])
        : DEFAULT_WALLETS.map((w, i) => ({ ...w, id: `w-${i}` }));

    for (const m of rawMedia.slice(0, 4)) {
      if (m.base64_data) {
        mediaBinaries.push({
          mimeType: m.mime_type,
          base64: m.base64_data,
          mediaType: m.media_type,
          fileName: m.file_name,
        });
      }
    }

    const triageResult = await runMultimodalTriage({
      rawText,
      mediaBinaries,
      categories,
      wallets,
    });

    const batch: CaptureBatch = {
      id: batchId,
      source,
      raw_text: rawText,
      raw_media: rawMedia,
      ai_preview_json: triageResult.items,
      status: "pending",
      created_at: new Date().toISOString(),
    };

    return NextResponse.json({
      batch,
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
