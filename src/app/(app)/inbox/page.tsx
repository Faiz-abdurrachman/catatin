"use client";

import { Check, Inbox, Sparkles, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import { formatWIBDate } from "@/lib/utils";

function InboxContent() {
  const searchParams = useSearchParams();
  const deepLinkBatchId = searchParams.get("batch");
  const { pendingBatches, setActivePreviewBatch, discardBatch } = useCatatin();

  // Auto-open preview modal if navigated from Telegram "[Edit di Web Catatin]" button
  useEffect(() => {
    if (!deepLinkBatchId || pendingBatches.length === 0) return;
    const found = pendingBatches.find((b) => b.id === deepLinkBatchId);
    if (found) setActivePreviewBatch(found);
  }, [deepLinkBatchId, pendingBatches, setActivePreviewBatch]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Inbox Preview</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Antrean catatan mentah dari Web, Android Share Sheet, dan Telegram Bot
          yang siap kamu review & 1-klik simpan.
        </p>
      </div>

      {pendingBatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-16 text-center space-y-2">
          <Inbox className="h-8 w-8 mx-auto text-[var(--text-muted)]" />
          <div className="text-sm font-medium">Inbox bersih!</div>
          <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto">
            Semua tangkapan dari Brain Dump, Share Sheet HP, dan Telegram sudah
            rapi masuk ke kategori masing-masing.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pendingBatches.map((batch) => (
            <div
              key={batch.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                    {batch.source}
                  </span>
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    {formatWIBDate(batch.created_at, { withTime: true })}
                  </span>
                </div>
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {batch.ai_preview_json.length} item terdeteksi
                </span>
              </div>

              {batch.raw_text && (
                <p className="rounded-xl bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                  {batch.raw_text}
                </p>
              )}

              <div className="flex flex-wrap gap-1.5">
                {batch.ai_preview_json.map((it) => (
                  <span
                    key={it.temp_id}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-2.5 py-1 text-[11px]"
                  >
                    <Sparkles className="h-3 w-3 text-emerald-500" />
                    <span className="font-medium">{it.title}</span>
                    <span className="text-[var(--text-muted)]">
                      ({it.category_slug})
                    </span>
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]/70">
                <button
                  type="button"
                  onClick={() => discardBatch(batch.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Buang
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreviewBatch(batch)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Review & Simpan Semua
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
          Memuat Inbox...
        </div>
      }
    >
      <InboxContent />
    </Suspense>
  );
}
