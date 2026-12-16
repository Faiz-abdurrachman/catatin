/**
 * Android-first low-bandwidth MediaRecorder helper with iOS Safari safe fallback.
 * Uses 24kbps Opus on Android Chrome (~90KB per 30s voice note — 5x faster upload on 4G),
 * and cleanly falls back to audio/mp4 or default MediaRecorder on Safari.
 */

export interface VoiceRecorderResult {
  recorder: MediaRecorder;
  preferredMime: string;
}

export function createVoiceRecorder(stream: MediaStream): VoiceRecorderResult {
  const supports =
    typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.isTypeSupported === "function";

  // Prefer Opus/WebM first (Android Chrome/Firefox -> tiny 24kbps speech files);
  // Safari skips webm and picks audio/mp4 cleanly.
  const isOpus = supports && MediaRecorder.isTypeSupported("audio/webm;codecs=opus");
  const preferredMime = isOpus
    ? "audio/webm;codecs=opus"
    : supports && MediaRecorder.isTypeSupported("audio/mp4")
      ? "audio/mp4"
      : supports && MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

  let recorder: MediaRecorder;
  if (isOpus) {
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: "audio/webm;codecs=opus",
        audioBitsPerSecond: 24000,
      });
      return { recorder, preferredMime };
    } catch {
      // Fallback below without audioBitsPerSecond
    }
  }

  try {
    recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);
  } catch {
    recorder = new MediaRecorder(stream);
  }

  return { recorder, preferredMime };
}

export function normalizeRecordedMime(
  recorderMime: string | undefined,
  preferredMime: string
): string {
  return (recorderMime || preferredMime || "audio/webm")
    .split(";")[0]
    .trim();
}
