/**
 * Pure zero-dependency Blob/Base64 helpers.
 * Kept strictly separate from Supabase uploaders so isolated routes like
 * Cece Marlika's Meal Prep Portal (/m/[token]) NEVER pull @supabase/supabase-js.
 */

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
