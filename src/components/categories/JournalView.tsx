"use client";

import { Image as ImageIcon, Mic, Plus, X } from "lucide-react";
import { useState } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { formatWIBDate } from "@/lib/utils";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

const MOODS = ["fokus", "senang", "tenang", "capek", "stres"];

export function JournalView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { createQuickEntry } = useCatatin();
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [mood, setMood] = useState("fokus");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    await createQuickEntry({
      temp_id: `jrn-${Date.now()}`,
      category_slug: category.slug,
      title: title.trim() || content.trim().slice(0, 56),
      content_md: content.trim(),
      occurred_at: new Date().toISOString(),
      tags: ["harian", mood],
      metadata: { mood },
      attach_media_indices: [],
    });
    setTitle("");
    setContent("");
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Keseharian</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Timeline catatan harian, refleksi, voice note cepat, dan tangkapan random.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Catatan Baru</span>
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
          Belum ada catatan keseharian. Lempar apa aja lewat Brain Dump!
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => {
            const moodVal = entry.metadata?.mood ? String(entry.metadata.mood) : null;
            const audios = entry.media.filter((m) => m.media_type === "audio" && m.url);
            const images = entry.media.filter((m) => m.media_type === "image" && m.url);

            return (
              <div
                key={entry.id}
                onClick={() => setSelectedEntry(entry)}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)] cursor-pointer space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    {formatWIBDate(entry.occurred_at, { withTime: true })}
                  </span>
                  {moodVal && (
                    <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 capitalize">
                      {moodVal}
                    </span>
                  )}
                </div>

                <h3 className="text-[15px] font-semibold leading-snug">
                  {entry.title}
                </h3>

                {entry.content_md && (
                  <p className="text-sm text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                    {entry.content_md}
                  </p>
                )}

                {audios.length > 0 && (
                  <div
                    className="pt-1"
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    <audio controls src={audios[0].url} className="h-8 w-full max-w-xs" />
                  </div>
                )}

                {images.length > 0 && (
                  <div className="flex gap-2 pt-1">
                    {images.slice(0, 3).map((img) => (
                      <img
                        key={img.id}
                        src={img.url}
                        alt=""
                        className="h-16 w-16 rounded-xl object-cover border border-[var(--border-subtle)]"
                      />
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  {entry.tags.map((t) => (
                    <span key={t}>#{t}</span>
                  ))}
                  {images.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3 w-3" /> {images.length}
                    </span>
                  )}
                  {audios.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Mic className="h-3 w-3" /> {audios.length}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleAdd}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Catatan Harian Baru</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul singkat"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Apa yang lagi dipikirin atau terjadi hari ini?"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              {MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className={`rounded-full border px-2.5 py-1 text-xs capitalize cursor-pointer ${
                    mood === m
                      ? "border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-medium"
                      : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Catatan
            </button>
          </form>
        </div>
      )}

      <EntryDetailDrawer
        entry={selectedEntry}
        category={category}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
