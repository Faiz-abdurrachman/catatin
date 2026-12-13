"use client";

import {
  Bell,
  CheckCircle2,
  CircleDashed,
  Loader2,
  Send,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { useCatatin } from "@/lib/store/CatatinContext";

interface EnvStatus {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  telegramConfigured: boolean;
  ownerEmailLocked: boolean;
  cronSecretConfigured: boolean;
  appUrl: string;
}

export default function SettingsPage() {
  const { mode, categories, wallets } = useCatatin();
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/workspace");
        if (res.ok) {
          const data = await res.json();
          if (data.envStatus) {
            setEnvStatus(data.envStatus);
            setWebhookUrl(
              data.envStatus.appUrl ||
                (typeof window !== "undefined" ? window.location.origin : "")
            );
          }
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const runTelegramAction = async (action: "register" | "test_morning_brief") => {
    setBusyAction(action);
    setFeedback(null);
    try {
      const res = await fetch("/api/telegram/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, appUrl: webhookUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal.");
      setFeedback({ type: "ok", text: data.message });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memproses aksi Telegram.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const StatusRow = ({
    label,
    ok,
    hint,
  }: {
    label: string;
    ok: boolean;
    hint: string;
  }) => (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div>
        <div className="text-xs font-medium">{label}</div>
        <div className="text-[11px] text-[var(--text-muted)]">{hint}</div>
      </div>
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold shrink-0 ${
          ok
            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
            : "bg-zinc-500/12 text-[var(--text-muted)]"
        }`}
      >
        {ok ? (
          <>
            <CheckCircle2 className="h-3 w-3" /> Aktif
          </>
        ) : (
          <>
            <CircleDashed className="h-3 w-3" /> Belum diisi
          </>
        )}
      </span>
    </div>
  );

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Pengaturan & Integrasi
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Status koneksi Supabase, Gemini AI, Bot Telegram, Morning Brief, & PWA Android.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold">Tampilan Tema</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Pilih mode terang atau gelap sesuai kenyamanan mata.
          </p>
        </div>
        <ThemeToggle />
      </section>

      {/* Readiness Checklist */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-500" />
            Status Koneksi Layanan
          </h2>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            Mode: {mode}
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <StatusRow
            label="Supabase (Postgres, Auth, Private Storage)"
            ok={Boolean(envStatus?.supabaseConfigured)}
            hint="NEXT_PUBLIC_SUPABASE_URL & keys"
          />
          <StatusRow
            label="Single-User Google Allowlist Lock"
            ok={Boolean(envStatus?.ownerEmailLocked)}
            hint="ALLOWED_OWNER_EMAIL (hanya email Google kamu yang boleh masuk)"
          />
          <StatusRow
            label="Gemini 2.5 Flash Multimodal AI"
            ok={Boolean(envStatus?.geminiConfigured)}
            hint="GEMINI_API_KEY (teks campur aduk, transkrip VN, & OCR foto)"
          />
          <StatusRow
            label="Telegram Bot Token"
            ok={Boolean(envStatus?.telegramConfigured)}
            hint="TELEGRAM_BOT_TOKEN & TELEGRAM_ALLOWED_USER_ID"
          />
          <StatusRow
            label="Vercel Cron Morning Brief (06:30 WIB)"
            ok={Boolean(envStatus?.cronSecretConfigured)}
            hint="CRON_SECRET — kirim jadwal kuliah & deadline tiap pagi"
          />
        </div>
      </section>

      {/* 1-Click Telegram Bot Webhook Setup */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Send className="h-4 w-4 text-sky-500" />
          <h2 className="text-sm font-semibold">
            Telegram Bot Webhook & Morning Brief
          </h2>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Setelah deploy ke Vercel dan isi <code>TELEGRAM_BOT_TOKEN</code> +{" "}
          <code>TELEGRAM_ALLOWED_USER_ID</code>, klik tombol di bawah untuk
          mengaktifkan bot serverless (gratis, tidak perlu server nyala 24 jam).
        </p>

        <div>
          <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
            URL Deployment Vercel (HTTPS)
          </label>
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://catatin.vercel.app"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-mono"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => runTelegramAction("register")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-50 cursor-pointer"
          >
            {busyAction === "register" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Aktifkan Telegram Webhook</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => runTelegramAction("test_morning_brief")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
          >
            {busyAction === "test_morning_brief" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bell className="h-3.5 w-3.5 text-indigo-500" />
            )}
            <span>Tes Morning Brief Sekarang</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Android PWA & Share Sheet Guide */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-semibold">
            Install di HP Android + Aktifkan Share Sheet
          </h2>
        </div>
        <ol className="list-decimal ml-4 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
          <li>
            Buka URL Vercel <strong>Catatin</strong> di Google Chrome Android.
          </li>
          <li>
            Tap menu <strong>⋮</strong> di kanan atas → pilih{" "}
            <strong>Install app / Tambahkan ke Layar Utama</strong>.
          </li>
          <li>
            Setelah terpasang, ikon <strong>Catatin</strong> otomatis muncul di
            menu <strong>Share</strong> HP kamu — langsung share teks, screenshot
            jadwal, atau foto struk dari WA/Galeri ke Catatin!
          </li>
        </ol>
      </section>

      {/* Workspace Summary */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-muted)] flex items-center justify-between">
        <span>
          Total Kategori Aktif: <strong className="text-[var(--text-primary)]">{categories.length}</strong> · Dompet:{" "}
          <strong className="text-[var(--text-primary)]">{wallets.length}</strong>
        </span>
        <span className="font-mono">Catatin v1.0</span>
      </section>
    </div>
  );
}
