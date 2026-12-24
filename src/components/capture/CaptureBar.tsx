"use client";

import {
  AlertTriangle,
  ArrowUp,
  Camera,
  Loader2,
  Lock,
  Mic,
  Paperclip,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createVoiceRecorder, normalizeRecordedMime } from "@/lib/media/audio";
import { uploadCaptureMedia } from "@/lib/media/compress";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { RawMediaInput } from "@/lib/types";
import { cn, detectLocalSecretPatterns } from "@/lib/utils";

const QUICK_EXAMPLES = [
  "Tadi beli kopi 28rb pake qris gopay, terus sore bench press 67.5kg 3x8 sama incline db 22kg 3x10, besok kelas kalkulus pindah ruang 401",
  "Deadline laporan praktikum jaringan komputer Jumat jam 23:59 upload ke LMS",
  "Catat materi sistem operasi: deadlock terjadi jika 4 syarat terpenuhi (mutual exclusion, hold and wait, no preemption, circular wait)",
];

export function CaptureBar({
  initialText = "",
  shareBatchId = "",
  autoAnalyze = false,
  compact = false,
  onSuccessMessage,
}: {
  initialText?: string;
  shareBatchId?: string;
  autoAnalyze?: boolean;
  compact?: boolean;
  onSuccessMessage?: (msg: string) => void;
}) {
  const { user, submitBrainDump } = useCatatin();
  const [text, setText] = useState(initialText);
  const [attachments, setAttachments] = useState<RawMediaInput[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autoStatus, setAutoStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Voice Note Recorder state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoTriggeredKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialText) setText(initialText);
  }, [initialText]);

  // One-shot auto-analyze flow for Android PWA "Share -> Catatin"
  useEffect(() => {
    if (!autoAnalyze) return;
    const trimmedText = initialText.trim();
    const cleanBatchId = shareBatchId.trim();
    if (!trimmedText && !cleanBatchId) return;

    const triggerKey = `${cleanBatchId}|${trimmedText}`;
    if (autoTriggeredKeyRef.current === triggerKey) return;
    autoTriggeredKeyRef.current = triggerKey;

    // Clean URL params immediately so reload / back navigation never re-triggers
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }

    // Never auto-send potential passwords/PINs to server/AI
    if (trimmedText && detectLocalSecretPatterns(trimmedText).hasSecret) {
      return;
    }

    const lower = trimmedText.toLowerCase();
    const statusLabel =
      lower.includes("instagram.com") || lower.includes("instagr.am")
        ? "Membaca link & poster dari Instagram..."
        : cleanBatchId
          ? "Menganalisis gambar & link yang dibagikan..."
          : /https?:\/\//i.test(trimmedText)
            ? "Membaca link & merangkum dengan AI..."
            : "Menganalisis catatan dari Share Sheet...";

    void Promise.resolve().then(async () => {
      if (trimmedText) setText(trimmedText);
      setErrorMsg(null);
      setSubmitting(true);
      setAutoStatus(statusLabel);
      try {
        const res = await submitBrainDump({
          rawText: trimmedText,
          rawMedia: [],
          source: "share_sheet",
          shareBatchId: cleanBatchId || undefined,
        });
        setText("");
        setAttachments([]);
        if (res.warning && onSuccessMessage) {
          onSuccessMessage(res.warning);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memproses link yang dibagikan."
        );
      } finally {
        setSubmitting(false);
        setAutoStatus(null);
      }
    });
  }, [autoAnalyze, initialText, shareBatchId, submitBrainDump, onSuccessMessage]);

  // Auto-grow textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  // Cleanup recorder timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Local-only secret guard (never hits server)
  const secretAlert = useMemo(() => detectLocalSecretPatterns(text), [text]);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).slice(0, 4 - attachments.length);
      if (files.length === 0) return;

      setErrorMsg(null);
      setUploadingMedia(true);
      try {
        const uploaded: RawMediaInput[] = [];
        for (const f of files) {
          const item = await uploadCaptureMedia(f, user?.id);
          uploaded.push(item);
        }
        setAttachments((prev) => [...prev, ...uploaded]);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Gagal unggah media.");
      } finally {
        setUploadingMedia(false);
      }
    },
    [attachments.length, user?.id]
  );

  // Direct Ctrl+V Screenshot / Image Paste
  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) pastedImages.push(file);
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        handleFiles(pastedImages);
      }
    },
    [handleFiles]
  );

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg("Browser tidak mendukung rekam suara. Pastikan akses HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { recorder, preferredMime } = createVoiceRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecording(false);
        setRecordSeconds(0);

        const actualMime = normalizeRecordedMime(recorder.mimeType, preferredMime);
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size < 200) return;
        const ext = actualMime.includes("mp4") ? "m4a" : "webm";
        const audioFile = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: actualMime,
        });
        await handleFiles([audioFile]);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg("Izin mikrofon ditolak atau mikrofon tidak ditemukan.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSubmit = async () => {
    if ((!text.trim() && attachments.length === 0) || submitting || uploadingMedia) {
      return;
    }
    const trimmed = text.trim();
    const lower = trimmed.toLowerCase();
    setErrorMsg(null);
    setSubmitting(true);
    if (lower.includes("instagram.com") || lower.includes("instagr.am")) {
      setAutoStatus("Membaca link & poster dari Instagram...");
    } else if (/https?:\/\//i.test(trimmed)) {
      setAutoStatus("Membaca link & merangkum dengan AI...");
    }
    try {
      const res = await submitBrainDump({
        rawText: trimmed,
        rawMedia: attachments,
        source: "web",
      });
      setText("");
      setAttachments([]);
      if (res.warning && onSuccessMessage) {
        onSuccessMessage(res.warning);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memproses catatan.");
    } finally {
      setSubmitting(false);
      setAutoStatus(null);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="w-full">
      <div
        className={cn(
          "rounded-2xl border bg-[var(--bg-surface)] transition-all shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
          recording
            ? "border-rose-500/60 ring-2 ring-rose-500/15"
            : "border-[var(--border-subtle)] focus-within:border-[var(--border-strong)]"
        )}
      >
        {/* Inline Share Sheet / Link Enricher Loading Status */}
        {autoStatus && (
          <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span className="truncate">{autoStatus}</span>
          </div>
        )}

        {/* Local secret warning before hitting AI */}
        {secretAlert.hasSecret && (
          <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span>
                <strong>Tunggu!</strong> {secretAlert.reasons[0]}. Jangan kirim
                password ke AI — simpan di Brankas terenkripsi.
              </span>
            </div>
            <Link
              href="/vault"
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-medium hover:bg-amber-500/30"
            >
              <Lock className="h-3 w-3" />
              Buka Brankas
            </Link>
          </div>
        )}

        {/* Attached Media Previews */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3.5">
            {attachments.map((att, idx) => (
              <div
                key={att.storage_path}
                className="relative group flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1.5 pr-7"
              >
                {att.media_type === "image" && att.url ? (
                  <img
                    src={att.url}
                    alt={att.file_name || "Lampiran"}
                    className="h-12 w-12 rounded-lg object-cover"
                  />
                ) : att.media_type === "audio" && att.url ? (
                  <div className="flex items-center gap-2 px-1">
                    <Mic className="h-4 w-4 text-rose-500 shrink-0" />
                    <audio controls src={att.url} className="h-8 w-44" />
                  </div>
                ) : (
                  <div className="px-2 py-1 text-xs text-[var(--text-secondary)]">
                    {att.file_name || "File"}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Hapus lampiran"
                  className="absolute right-1.5 top-1.5 rounded-full bg-[var(--bg-surface)] p-0.5 text-[var(--text-muted)] shadow-sm hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Main Textarea */}
        <div className="px-4 pt-3.5 pb-2">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                handleSubmit();
              }
            }}
            rows={compact ? 2 : 3}
            placeholder="Catat apa aja (boleh campur aduk, suara, atau foto)..."
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
        </div>

        {/* Action Toolbar (Thumb-friendly, single-line on 360px+) */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            {/* Hidden file inputs */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {/* Voice Note Button */}
            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-rose-600 cursor-pointer whitespace-nowrap min-h-[38px]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="font-mono tabular-nums">
                  {formatTimer(recordSeconds)}
                </span>
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={uploadingMedia || submitting}
                title="Rekam suara (Voice Note)"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer min-h-[38px]"
              >
                <Mic className="h-4 w-4 text-rose-500" />
                <span className="hidden sm:inline">Suara</span>
              </button>
            )}

            {/* Camera Button (Mobile-first) */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={uploadingMedia || submitting || attachments.length >= 4}
              title="Ambil foto struk / papan tulis"
              className="inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer sm:hidden min-h-[38px]"
            >
              <Camera className="h-4 w-4 text-sky-500" />
            </button>

            {/* Upload Photo / Screenshot / Audio */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingMedia || submitting || attachments.length >= 4}
              title="Upload foto, screenshot, atau audio"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer min-h-[38px]"
            >
              {uploadingMedia ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4 text-sky-500" />
              )}
              <span className="hidden sm:inline">Foto / File</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline text-[11px] text-[var(--text-muted)] font-mono">
              Ctrl+Enter
            </span>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={
                submitting ||
                uploadingMedia ||
                recording ||
                (!text.trim() && attachments.length === 0)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 sm:px-4 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap min-h-[38px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Proses...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Rapikan AI</span>
                  <ArrowUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 px-1">
          {errorMsg}
        </p>
      )}

      {/* Quick try examples — single horizontal swipe row on mobile, never wraps into clutter */}
      {!compact && !text && attachments.length === 0 && (
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="text-[11px] text-[var(--text-muted)] shrink-0 mr-0.5">
            Contoh:
          </span>
          {QUICK_EXAMPLES.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setText(ex)}
              className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {i === 0
                ? "Kopi + Gym + Kelas"
                : i === 1
                  ? "Deadline Tugas"
                  : "Catatan Materi"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
