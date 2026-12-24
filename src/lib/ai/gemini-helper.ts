import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";

/**
 * Strips codec parameters (e.g. "audio/webm;codecs=opus" -> "audio/webm")
 * so Gemini inlineData always receives clean MIME types from Chrome Android & iOS Safari.
 */
export function normalizeGeminiMimeType(mime?: string): string {
  if (!mime) return "application/octet-stream";
  const base = mime.split(";")[0].trim().toLowerCase();
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  return base || "application/octet-stream";
}

/**
 * Calls Gemini with automatic fallback across fast multimodal models
 * whenever Google's primary model experiences temporary 503 high-demand spikes.
 */
export async function generateContentResilient(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, "model">,
  primaryModel?: string
) {
  const candidates = [
    primaryModel?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
  ].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);

  let lastErr: unknown = null;
  for (const model of candidates) {
    try {
      return await ai.models.generateContent({
        ...params,
        model,
      });
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isFallbackable =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("429") ||
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("overloaded") ||
        msg.includes("high demand");
      if (!isFallbackable) throw err;
    }
  }
  throw lastErr;
}
