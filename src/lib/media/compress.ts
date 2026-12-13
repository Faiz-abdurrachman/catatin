/**
 * Client-side media compression & direct-to-Supabase Storage uploader.
 * Bypassing Next.js API body limits prevents Vercel's 4.5MB 413 Payload Too Large error
 * when uploading high-resolution Android camera photos or long voice notes.
 */

import { createSupabaseBrowserClient, isSupabaseConfigured } from "../supabase/client";
import type { RawMediaInput } from "../types";

export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.84
): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width <= maxDimension && height <= maxDimension && file.size < 900_000) {
        resolve(file);
        return;
      }

      if (width > height && width > maxDimension) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else if (height > maxDimension) {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const outName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
          resolve(new File([blob], outName, { type: "image/jpeg" }));
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function extractBase64FromDataUrl(dataUrl: string): string {
  const idx = dataUrl.indexOf(",");
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export async function uploadCaptureMedia(
  file: File,
  userId?: string | null
): Promise<RawMediaInput> {
  const isImage = file.type.startsWith("image/");
  const isAudio = file.type.startsWith("audio/");
  const mediaType: "image" | "audio" | "file" = isImage
    ? "image"
    : isAudio
      ? "audio"
      : "file";

  const processedFile = isImage ? await compressImageFile(file) : file;

  if (isSupabaseConfigured() && userId) {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      const ext = processedFile.name.split(".").pop() || (isImage ? "jpg" : "webm");
      const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storagePath = `${userId}/${mediaType}s/${safeName}`;

      const { error } = await supabase.storage
        .from("catatin-media")
        .upload(storagePath, processedFile, {
          contentType: processedFile.type || "application/octet-stream",
          upsert: false,
        });

      if (error) {
        throw new Error(`Gagal upload media: ${error.message}`);
      }

      const { data: signed } = await supabase.storage
        .from("catatin-media")
        .createSignedUrl(storagePath, 3600);

      return {
        storage_path: storagePath,
        url: signed?.signedUrl,
        media_type: mediaType,
        mime_type: processedFile.type || "application/octet-stream",
        file_name: processedFile.name,
      };
    }
  }

  // Local preview mode: store compact data URL directly
  const dataUrl = await blobToDataUrl(processedFile);
  return {
    storage_path: `local/${mediaType}s/${Date.now()}-${processedFile.name}`,
    url: dataUrl,
    media_type: mediaType,
    mime_type: processedFile.type || "application/octet-stream",
    file_name: processedFile.name,
    base64_data: extractBase64FromDataUrl(dataUrl),
  };
}
