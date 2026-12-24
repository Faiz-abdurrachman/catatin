"use client";

import {
  Calendar,
  Edit3,
  Mic,
  Save,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { LiteMarkdown } from "@/components/ui/LiteMarkdown";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { formatWIBDate } from "@/lib/utils";

export function EntryDetailDrawer({
  entry,
  category,
  onClose,
}: {
  entry: CatatinEntry | null;
  category?: Category;
  onClose: () => void;
}) {
  const { updateEntry, deleteEntry } = useCatatin();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(entry?.title || "");
  const [content, setContent] = useState(entry?.content_md || "");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signedMap, setSignedMap] = useState<Record<string, string>>({});

  // On-demand media URL signing for older entries skipped during lightweight initial workspace load
  useEffect(() => {
    if (!entry) return;
    const missingPaths = entry.media
      .filter((m) => !m.url && m.storage_path && !m.storage_path.startsWith("local/"))
      .map((m) => m.storage_path);
    if (missingPaths.length === 0) return;

    let cancelled = false;
    fetch("/api/media/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: missingPaths }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.urls) {
          setSignedMap((prev) => ({ ...prev, ...data.urls }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [entry]);

  const resolvedMedia = useMemo(
    () =>
      (entry?.media || []).map((m) => ({
        ...m,
        url: m.url || signedMap[m.storage_path],
      })),
    [entry?.media, signedMap]
  );

  if (!entry) return null;

  const startEdit = () => {
    setTitle(entry.title);
    setContent(entry.content_md);
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateEntry(entry.id, {
        title: title.trim() || entry.title,
        content_md: content,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Hapus catatan ini permanen?")) return;
    await deleteEntry(entry.id);
    onClose();
  };

  const images = resolvedMedia.filter((m) => m.media_type === "image" && m.url);
  const audios = resolvedMedia.filter((m) => m.media_type === "audio" && m.url);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/45"
        onClick={onClose}
      >
        <div
          className="h-full w-full max-w-xl bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
            <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 truncate">
              <span className="font-medium text-[var(--text-secondary)]">
                {category?.name || "Catatan"}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatWIBDate(entry.occurred_at, { withTime: true })}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {!editing ? (
                <button
                  type="button"
                  onClick={startEdit}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Edit catatan"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-solid-fg)] cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> Simpan
                </button>
              )}
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                title="Hapus"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {editing ? (
              <div className="space-y-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-base font-semibold focus:outline-none"
                />
                <textarea
                  rows={12}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tulis catatan dalam format Markdown..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono leading-relaxed focus:outline-none"
                />
              </div>
            ) : (
              <>
                <h2 className="text-xl font-semibold tracking-tight leading-snug">
                  {entry.title}
                </h2>

                {/* Structured Topic / External Links for Skills, Lomba & Collections */}
                {(entry.metadata?.topic ||
                  entry.metadata?.organizer ||
                  entry.metadata?.url ||
                  entry.metadata?.register_url) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.metadata?.topic && (
                      <span className="rounded-lg border border-teal-500/25 bg-teal-500/10 px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                        {String(entry.metadata.topic)}
                      </span>
                    )}
                    {entry.metadata?.organizer && (
                      <span className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        {String(entry.metadata.organizer)}
                      </span>
                    )}
                    {typeof entry.metadata?.url === "string" &&
                      (entry.metadata.url.startsWith("https://") ||
                        entry.metadata.url.startsWith("http://")) && (
                        <a
                          href={entry.metadata.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:bg-[var(--bg-subtle)]"
                        >
                          Buka Sumber ↗
                        </a>
                      )}
                    {typeof entry.metadata?.register_url === "string" &&
                      (entry.metadata.register_url.startsWith("https://") ||
                        entry.metadata.register_url.startsWith("http://")) && (
                        <a
                          href={entry.metadata.register_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-solid-fg)]"
                        >
                          Link Daftar ↗
                        </a>
                      )}
                  </div>
                )}

                {entry.ai_summary && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/6 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      Ringkasan AI
                    </div>
                    <p className="leading-relaxed">{entry.ai_summary}</p>
                  </div>
                )}

                {entry.content_md && (
                  <div className="catatin-prose">
                    <LiteMarkdown content={entry.content_md} />
                  </div>
                )}
              </>
            )}

            {/* Audio Voice Notes */}
            {audios.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-rose-500" />
                  Rekaman Suara ({audios.length})
                </div>
                {audios.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2"
                  >
                    <audio controls preload="none" src={a.url} className="w-full h-9" />
                    {a.extracted_text && (
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        <strong>Transkrip:</strong> {a.extracted_text}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Photos / Receipts / Whiteboard Lightbox */}
            {images.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  Lampiran Foto ({images.length})
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {images.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setLightboxUrl(img.url || null)}
                      className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] cursor-pointer"
                    >
                      <img
                        src={img.url}
                        alt={img.file_name || "Lampiran"}
                        loading="lazy"
                        decoding="async"
                        className="h-40 w-full object-cover transition-transform group-hover:scale-105"
                      />
                      <span className="absolute right-2 bottom-2 rounded-lg bg-black/60 p-1.5 text-white opacity-80 group-hover:opacity-100">
                        <ZoomIn className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            {entry.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                {entry.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}

            {/* Audit Log Catatan */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[11px] text-[var(--text-muted)] space-y-1">
              <div className="font-semibold text-[var(--text-secondary)]">
                Log Catatan
              </div>
              {(entry.metadata?.source_platform || entry.metadata?.sender) && (
                <div>
                  Sumber:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {String(entry.metadata?.source_platform || "web")}
                  </strong>
                  {entry.metadata?.sender && (
                    <>
                      {" "}
                      · Akun/Pengirim:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {String(entry.metadata.sender)}
                      </strong>
                    </>
                  )}
                </div>
              )}
              {entry.metadata?.shared_at && (
                <div>
                  Dibagikan ·{" "}
                  {formatWIBDate(String(entry.metadata.shared_at), {
                    withTime: true,
                  })}
                </div>
              )}
              <div>
                Ditambahkan oleh <strong className="text-[var(--text-primary)]">Faiz</strong>{" "}
                · {formatWIBDate(entry.created_at || entry.occurred_at, { withTime: true })}
              </div>
              {entry.updated_at &&
                entry.created_at &&
                Math.abs(
                  new Date(entry.updated_at).getTime() -
                    new Date(entry.created_at).getTime()
                ) > 5000 && (
                  <div>
                    Terakhir diubah ·{" "}
                    {formatWIBDate(entry.updated_at, { withTime: true })}
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Zoom lampiran"
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain"
          />
        </div>
      )}
    </>
  );
}
