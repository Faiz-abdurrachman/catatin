import { NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RawMediaInput } from "@/lib/types";

/**
 * Android PWA Web Share Target handler.
 * Triggered when Faiz clicks "Share -> Catatin" from WhatsApp, Gallery, Chrome, or Instagram.
 */
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;

  try {
    const formData = await request.formData();
    const title = String(formData.get("title") || "").trim();
    const text = String(formData.get("text") || "").trim();
    const sharedUrl = String(formData.get("url") || "").trim();
    const files = formData
      .getAll("media")
      .filter((f): f is File => f instanceof File && f.size > 0);

    const combinedText = [title, text, sharedUrl]
      .filter(Boolean)
      .join("\n")
      .trim();

    const auth = await getAuthenticatedOwner();

    // If Supabase mode and authenticated, upload shared files directly and create a pending batch
    if (auth.mode === "supabase" && auth.user && files.length > 0) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const uploadedMedia: RawMediaInput[] = [];
        for (const file of files.slice(0, 3)) {
          const isImg = file.type.startsWith("image/");
          const isAud = file.type.startsWith("audio/");
          const mediaType = isImg ? "image" : isAud ? "audio" : "file";
          const ext = file.name.split(".").pop() || (isImg ? "jpg" : "bin");
          const storagePath = `${auth.user.id}/${mediaType}s/share-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
          const buf = Buffer.from(await file.arrayBuffer());
          const { error } = await supabase.storage
            .from("catatin-media")
            .upload(storagePath, buf, {
              contentType: file.type || "application/octet-stream",
            });
          if (!error) {
            uploadedMedia.push({
              storage_path: storagePath,
              media_type: mediaType,
              mime_type: file.type || "application/octet-stream",
              file_name: file.name,
            });
          }
        }

        const { data: batch } = await supabase
          .from("capture_batches")
          .insert({
            user_id: auth.user.id,
            source: "share_sheet",
            raw_text: combinedText,
            raw_media: uploadedMedia,
            ai_preview_json: [],
            status: "pending",
          })
          .select("id")
          .single();

        if (batch?.id) {
          return NextResponse.redirect(
            `${origin}/?shareBatch=${batch.id}&autoAnalyze=1`,
            303
          );
        }
      }
    }

    const params = new URLSearchParams();
    if (combinedText) {
      params.set("sharedText", combinedText.slice(0, 1500));
      params.set("autoAnalyze", "1");
    }
    const qs = params.toString();
    return NextResponse.redirect(qs ? `${origin}/?${qs}` : `${origin}/`, 303);
  } catch (err) {
    console.error("[Share Target Error]", err);
    return NextResponse.redirect(`${origin}/`, 303);
  }
}
