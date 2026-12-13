"use client";

import {
  BookOpen,
  Image as ImageIcon,
  Mic,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { cn, formatWIBDate } from "@/lib/utils";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

export function StudyView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { createQuickEntry } = useCatatin();
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [subject, setSubject] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const subjects = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => {
      const sub = String(e.metadata?.subject || "Umum").trim();
      if (sub) set.add(sub);
    });
    return [...set];
  }, [entries]);

  const filtered = useMemo(() => {
    if (selectedSubject === "all") return entries;
    return entries.filter(
      (e) => String(e.metadata?.subject || "Umum").trim() === selectedSubject
    );
  }, [entries, selectedSubject]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await createQuickEntry({
      temp_id: `study-${Date.now()}`,
      category_slug: category.slug,
      title: title.trim(),
      content_md: content.trim(),
      occurred_at: new Date().toISOString(),
      tags: ["materi"],
      metadata: { subject: subject.trim() || "Umum" },
      attach_media_indices: [],
    });
    setTitle("");
    setContent("");
    setSubject("");
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Materi & Catatan Belajar
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Catatan kuliah Markdown, ringkasan otomatis AI, foto papan tulis, & rekaman penjelasan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Catat Materi</span>
        </button>
      </div>

      {/* Subject filter pills */}
      {subjects.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedSubject("all")}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer",
              selectedSubject === "all"
                ? "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            )}
          >
            Semua ({entries.length})
          </button>
          {subjects.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => setSelectedSubject(sub)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer",
                selectedSubject === sub
                  ? "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              )}
            >
              {sub}
            </button>
          ))}
        </div>
      )}

      {/* Study Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
          Belum ada catatan materi. Foto papan tulis atau rekam penjelasan dosen langsung lewat Brain Dump!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((entry) => {
            const sub = String(entry.metadata?.subject || "Umum");
            const imgCount = entry.media.filter((m) => m.media_type === "image").length;
            const audCount = entry.media.filter((m) => m.media_type === "audio").length;
            return (
              <div
                key={entry.id}
                onClick={() => setSelectedEntry(entry)}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                      <BookOpen className="h-3 w-3" />
                      {sub}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {formatWIBDate(entry.occurred_at, { short: true })}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold leading-snug">
                    {entry.title}
                  </h3>

                  {entry.ai_summary ? (
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                      <Sparkles className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
                      <span>{entry.ai_summary}</span>
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                      {entry.content_md}
                    </p>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)]/70 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <div className="flex items-center gap-2">
                    {imgCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                        <ImageIcon className="h-3 w-3" /> {imgCount} foto
                      </span>
                    )}
                    {audCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-rose-500">
                        <Mic className="h-3 w-3" /> {audCount} VN
                      </span>
                    )}
                    {imgCount === 0 && audCount === 0 && (
                      <span>Markdown note</span>
                    )}
                  </div>
                  <span className="font-medium text-[var(--text-secondary)]">
                    Baca detail →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Study Composer Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleQuickAdd}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Catatan Materi Baru</h3>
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
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Mata Kuliah / Topik (misal: Sistem Operasi, Kalkulus)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul Materi"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm font-medium"
            />
            <textarea
              rows={7}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Tulis catatan lengkap dalam format Markdown (## Subjudul, - poin, `kode`)..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs font-mono leading-relaxed"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Materi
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
