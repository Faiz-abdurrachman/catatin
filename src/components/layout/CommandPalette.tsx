"use client";

import {
  ArrowRight,
  Lock,
  MessageSquareText,
  Search,
  Settings,
  Sparkles,
  Utensils,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import { formatWIBDate } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";

export function CommandPalette() {
  const router = useRouter();
  const { commandOpen, setCommandOpen, categories, entries } = useCatatin();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [commandOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && commandOpen) setCommandOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commandOpen, setCommandOpen]);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const matchedEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 6);
    return entries
      .filter((e) => {
        const cat = catMap.get(e.category_id);
        const mediaText = e.media.map((m) => m.extracted_text || "").join(" ");
        const gymText = (e.gym?.exercises || [])
          .map((x) => x.exercise_name)
          .join(" ");
        const metaText = [
          e.metadata?.organizer,
          e.metadata?.topic,
          e.metadata?.prize,
          e.metadata?.sender,
          e.metadata?.url,
        ]
          .filter(Boolean)
          .join(" ");
        const blob = `${e.title} ${e.content_md} ${e.ai_summary || ""} ${cat?.name || ""} ${e.tags.join(" ")} ${e.finance?.merchant || ""} ${gymText} ${mediaText} ${metaText}`.toLowerCase();
        return blob.includes(q);
      })
      .slice(0, 10);
  }, [catMap, entries, query]);

  if (!commandOpen) return null;

  const navigate = (href: string) => {
    setCommandOpen(false);
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[10vh] px-4"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari catatan, transaksi, gerakan gym, materi, atau kategori..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-3">
          {/* Quick Actions */}
          <div>
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Navigasi Cepat
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => navigate("/")}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                <span>Brain Dump</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/ask")}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <MessageSquareText className="h-3.5 w-3.5 text-indigo-500" />
                <span>Tanya Catatin (AI)</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/meal-prep")}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Utensils className="h-3.5 w-3.5 text-emerald-500" />
                <span>Meal Prep (Cece)</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/vault")}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5 text-amber-500" />
                <span>Brankas Password</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Pengaturan & Telegram</span>
              </button>
            </div>
          </div>

          {/* Matching Entries (Zero Vault Exposure) */}
          <div>
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {query ? `Hasil Pencarian (${matchedEntries.length})` : "Catatan Terbaru"}
            </div>
            {matchedEntries.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                Tidak ditemukan. Coba tanya langsung di{" "}
                <button
                  type="button"
                  onClick={() => navigate(`/ask?q=${encodeURIComponent(query)}`)}
                  className="text-[var(--text-primary)] underline cursor-pointer"
                >
                  Tanya Catatin
                </button>
                .
              </div>
            ) : (
              <div className="space-y-0.5">
                {matchedEntries.map((e) => {
                  const cat = catMap.get(e.category_id);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() =>
                        navigate(`/c/${cat?.slug || "keseharian"}?entry=${e.id}`)
                      }
                      className="w-full flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CategoryIcon
                          name={cat?.icon || "FileText"}
                          className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {e.title}
                          </div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {cat?.name} · {formatWIBDate(e.occurred_at, { short: true })}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-4 py-2 text-[10px] text-[var(--text-muted)]">
          <span>Brankas Password tidak diindeks demi keamanan</span>
          <span className="font-mono">ESC untuk tutup</span>
        </div>
      </div>
    </div>
  );
}
