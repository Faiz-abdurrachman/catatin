"use client";

import {
  ArrowRight,
  ArrowUp,
  Loader2,
  Lock,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { AskMessage } from "@/lib/types";
import { formatWIBDate } from "@/lib/utils";

const SUGGESTED_QUESTIONS = [
  "Bulan ini gw habis berapa buat ngopi dan makan?",
  "Terakhir gw bench press beban berapa dan PR gw berapa?",
  "Jadwal kelas hari ini sama deadline terdekat apa aja?",
  "Rangkum catatan materi Struktur Data kemarin",
];

function AskContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const { mode, categories, entries } = useCatatin();

  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [input, setInput] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    const userMsg: AskMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          categories: mode === "local-preview" ? categories : undefined,
          entries: mode === "local-preview" ? entries : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal bertanya.");

      const assistantMsg: AskMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        references: data.references || [],
        metrics: data.metrics || [],
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error ? err.message : "Maaf, terjadi kesalahan.",
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-10rem)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-xl font-semibold tracking-tight inline-flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-indigo-500" />
            <span>Tanya Catatin</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Tanya angka pengeluaran, rekor gym, jadwal, atau rangkuman materi dari seluruh catatanmu.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/8 px-2.5 py-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
          <Lock className="h-3 w-3" />
          Brankas Password terisolasi (0% akses AI)
        </span>
      </div>

      {/* Chat Transcript */}
      <div className="flex-1 py-5 space-y-5 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="py-10 text-center space-y-5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <Sparkles className="h-5 w-5 text-emerald-500" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                Cari & rangkum catatanmu dalam hitungan detik
              </h2>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Hitungan keuangan, rekor beban gym, dan jadwal diambil langsung
                dari data terstruktur sehingga hasilnya akurat.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-2xl mx-auto">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => sendQuestion(sq)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  &ldquo;{sq}&rdquo;
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={
                m.role === "user"
                  ? "flex justify-end"
                  : "flex justify-start"
              }
            >
              {m.role === "user" ? (
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--accent-solid)] px-4 py-2.5 text-sm text-[var(--accent-solid-fg)]">
                  {m.content}
                </div>
              ) : (
                <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3.5">
                  {/* Accurate Computed Metric Chips */}
                  {m.metrics && m.metrics.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {m.metrics.map((met, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5"
                        >
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {met.label}
                          </div>
                          <div className="text-xs font-semibold font-mono tabular-nums">
                            {met.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Markdown Answer */}
                  <div className="catatin-prose text-sm">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {m.content}
                    </ReactMarkdown>
                  </div>

                  {/* Source Reference Cards */}
                  {m.references && m.references.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Sumber Catatan ({m.references.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {m.references.map((ref) => (
                          <Link
                            key={ref.entry_id}
                            href={`/c/${ref.category_slug}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs hover:border-[var(--border-strong)]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium">
                                {ref.title}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)] truncate">
                                {ref.category_name} ·{" "}
                                {formatWIBDate(ref.occurred_at, { short: true })}
                              </div>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Mencari & menghitung dari catatanmu...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="sticky bottom-16 md:bottom-0 pt-3 bg-[var(--bg-canvas)]"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-sm focus-within:border-[var(--border-strong)]">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya apapun dari catatanmu..."
            className="flex-1 bg-transparent px-2.5 py-1.5 text-sm focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center rounded-xl bg-[var(--accent-solid)] p-2.5 text-[var(--accent-solid-fg)] disabled:opacity-40 cursor-pointer"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
          Memuat Tanya Catatin...
        </div>
      }
    >
      <AskContent />
    </Suspense>
  );
}
