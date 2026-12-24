"use client";

import { Lock, ShieldCheck, Sparkles } from "lucide-react";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

function LoginContent() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const nextPath = searchParams.get("next") || "/";
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    errorParam === "unauthorized_email"
      ? "Akun Google ini tidak terdaftar sebagai pemilik Catatin."
      : errorParam === "auth_failed"
        ? "Login gagal atau dibatalkan. Silakan coba lagi."
        : null
  );

  const configured = isSupabaseConfigured();

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    if (!configured) {
      window.location.href = "/";
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) throw error;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memulai login Google.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/chibi-badge.webp"
            alt="Catatin"
            width={44}
            height={44}
            decoding="async"
            className="h-11 w-11 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
          />
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Catatin</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Personal Second Brain
            </p>
          </div>
        </div>

        <h2 className="text-xl font-semibold tracking-tight mb-1.5">
          Masuk ke ruang catatanmu
        </h2>
        <p className="text-sm text-[var(--text-secondary)] mb-6 leading-relaxed">
          Satu tempat buat lempar catatan harian, keuangan, gym, jadwal, materi,
          dan brankas password terenkripsi.
        </p>

        {errorMsg && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-solid)] text-[var(--accent-solid-fg)] px-4 py-3 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          {configured ? (
            <>
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.74 4.35-5.27 4.35-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.21 14.69 3.3 12.17 3.3 7.21 3.3 3.2 7.31 3.2 12.27s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.37z"
                />
              </svg>
              <span>{loading ? "Menghubungkan..." : "Lanjutkan dengan Google"}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Masuk Mode Pratinjau Lokal</span>
            </>
          )}
        </button>

        <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] space-y-2 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>Terkunci khusus 1 email pemilik (allowlist).</span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>Brankas Password terenkripsi AES-256-GCM di browser.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
          Memuat...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
