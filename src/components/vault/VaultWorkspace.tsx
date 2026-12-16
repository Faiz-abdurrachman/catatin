"use client";

import {
  Check,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import type {
  VaultConfigRecord,
  VaultItemDecrypted,
  VaultItemEncrypted,
} from "@/lib/types";
import {
  decryptVaultPayload,
  encryptVaultPayload,
  generateStrongPassword,
  initializeVaultCrypto,
  parseQuickPasteCredentialLocal,
  recoverVaultAndResetPin,
  unlockVaultWithPin,
} from "@/lib/vault/crypto";

const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes idle auto-lock

export function VaultWorkspace() {
  const {
    loadVaultEncrypted,
    saveVaultConfig,
    saveVaultItemEncrypted,
    deleteVaultItemEncrypted,
  } = useCatatin();

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<VaultConfigRecord | null>(null);
  const [encryptedItems, setEncryptedItems] = useState<VaultItemEncrypted[]>([]);
  const [dek, setDek] = useState<CryptoKey | null>(null);
  const [items, setItems] = useState<VaultItemDecrypted[]>([]);

  // Setup & Unlock states
  const [pinInput, setPinInput] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [freshRecoveryKey, setFreshRecoveryKey] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");
  const [newPinInput, setNewPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Unlocked UI states
  const [search, setSearch] = useState("");
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [quickPasteText, setQuickPasteText] = useState("");
  const [formService, setFormService] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formUser, setFormUser] = useState("");
  const [formPass, setFormPass] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lockVault = useCallback(() => {
    setDek(null);
    setItems([]);
    setRevealedIds(new Set());
    setPinInput("");
  }, []);

  // Auto-lock timer when unlocked
  useEffect(() => {
    if (!dek) return;
    const resetTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        lockVault();
      }, AUTO_LOCK_MS);
    };
    resetTimer();
    const events = ["mousedown", "keydown", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, resetTimer));
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [dek, lockVault]);

  useEffect(() => {
    (async () => {
      try {
        const loaded = await loadVaultEncrypted();
        setConfig(loaded.config);
        setEncryptedItems(loaded.items);
      } finally {
        setLoading(false);
      }
    })();
  }, [loadVaultEncrypted]);

  const decryptAll = async (key: CryptoKey, encList: VaultItemEncrypted[]) => {
    const decrypted: VaultItemDecrypted[] = [];
    for (const row of encList) {
      try {
        const plain = await decryptVaultPayload(key, row.iv, row.ciphertext);
        decrypted.push({
          id: row.id,
          ...plain,
          updated_at: row.updated_at,
        });
      } catch {
        // skip corrupted row
      }
    }
    setItems(decrypted);
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pinInput.trim().length < 4) {
      setError("Master PIN minimal 4 karakter.");
      return;
    }
    if (pinInput !== pinConfirm) {
      setError("Konfirmasi PIN tidak cocok.");
      return;
    }
    setBusy(true);
    try {
      const { config: newCfg, dek: newDek, recoveryKey } =
        await initializeVaultCrypto(pinInput);
      await saveVaultConfig(newCfg);
      setConfig(newCfg);
      setDek(newDek);
      setFreshRecoveryKey(recoveryKey);
      setItems([]);
      setPinInput("");
      setPinConfirm("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal setup Brankas.");
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setError(null);
    setBusy(true);
    try {
      const unlockedDek = await unlockVaultWithPin(pinInput, config);
      setDek(unlockedDek);
      await decryptAll(unlockedDek, encryptedItems);
      setPinInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "PIN salah.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setError(null);
    setBusy(true);
    try {
      const { updatedConfig, dek: recoveredDek } = await recoverVaultAndResetPin(
        recoveryKeyInput,
        newPinInput,
        config
      );
      await saveVaultConfig(updatedConfig);
      setConfig(updatedConfig);
      setDek(recoveredDek);
      await decryptAll(recoveredDek, encryptedItems);
      setRecoveryMode(false);
      setRecoveryKeyInput("");
      setNewPinInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery Key salah.");
    } finally {
      setBusy(false);
    }
  };

  const handleApplyQuickPaste = () => {
    if (!quickPasteText.trim()) return;
    const parsed = parseQuickPasteCredentialLocal(quickPasteText);
    setFormService(parsed.service);
    setFormUrl(parsed.url);
    setFormUser(parsed.username);
    setFormPass(parsed.password);
    setFormNotes(parsed.notes);
  };

  const handleSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dek || !formService.trim() || !formPass.trim()) return;
    setBusy(true);
    try {
      const payload = {
        service: formService.trim(),
        url: formUrl.trim(),
        username: formUser.trim(),
        password: formPass,
        notes: formNotes.trim(),
      };
      const { iv, ciphertext } = await encryptVaultPayload(dek, payload);
      const saved = await saveVaultItemEncrypted({ iv, ciphertext });
      setEncryptedItems((prev) => [saved, ...prev]);
      setItems((prev) => [
        { id: saved.id, ...payload, updated_at: saved.updated_at },
        ...prev,
      ]);
      setFormService("");
      setFormUrl("");
      setFormUser("");
      setFormPass("");
      setFormNotes("");
      setQuickPasteText("");
      setAddOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCredential = async (id: string) => {
    if (!confirm("Hapus password ini dari Brankas?")) return;
    await deleteVaultItemEncrypted(id);
    setEncryptedItems((prev) => prev.filter((x) => x.id !== id));
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) =>
      `${it.service} ${it.username} ${it.url} ${it.notes}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, search]);

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--text-muted)]">
        Memuat Brankas terenkripsi...
      </div>
    );
  }

  // 1. FIRST-TIME SETUP SCREEN
  if (!config) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                Aktifkan Brankas Password
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Zero-Knowledge · AES-256-GCM di browser
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-amber-500/6 p-3.5 text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
            <p>
              • Password dienkripsi di perangkatmu sebelum masuk database dan{" "}
              <strong>tidak pernah dikirim ke Gemini AI atau Telegram</strong>.
            </p>
            <p>
              • Setelah bikin Master PIN, kamu akan mendapat{" "}
              <strong>Recovery Key</strong> — simpan baik-baik untuk jaga-jaga jika lupa PIN.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSetup} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Buat Master PIN / Passphrase
              </label>
              <input
                type="password"
                required
                minLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Minimal 4 karakter (contoh: 6 digit PIN)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Ulangi Master PIN
              </label>
              <input
                type="password"
                required
                minLength={4}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value)}
                placeholder="Ketik ulang Master PIN"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Menyiapkan Enkripsi..." : "Buat Brankas Terenkripsi"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. ONE-TIME RECOVERY KEY BACKUP NOTICE (right after setup)
  if (freshRecoveryKey) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="rounded-2xl border border-amber-500/40 bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="text-base font-semibold">
              Simpan Recovery Key Ini Sekarang!
            </h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Karena Brankas dienkripsi end-to-end, server tidak tahu PIN kamu.
            Jika suatu saat lupa PIN, hanya kunci ini yang bisa memulihkan
            seluruh passwordmu.
          </p>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-center justify-between gap-2">
            <code className="text-xs sm:text-sm font-mono font-bold tracking-wider break-all">
              {freshRecoveryKey}
            </code>
            <button
              type="button"
              onClick={() => copyText("recovery", freshRecoveryKey)}
              className="rounded-lg border border-[var(--border-subtle)] p-2 hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
            >
              {copiedId === "recovery" ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFreshRecoveryKey(null)}
            className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
          >
            Saya Sudah Simpan Recovery Key → Masuk Brankas
          </button>
        </div>
      </div>
    );
  }

  // 3. LOCKED SCREEN
  if (!dek) {
    return (
      <div className="max-w-sm mx-auto py-10">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">
              Brankas Terkunci
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {recoveryMode
                ? "Masukkan Recovery Key & buat Master PIN baru."
                : "Masukkan Master PIN untuk membuka enkripsi lokal."}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {!recoveryMode ? (
            <form onSubmit={handleUnlock} className="space-y-3">
              <input
                type="password"
                autoFocus
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan Master PIN..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-center text-sm font-mono tracking-widest"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-50 cursor-pointer"
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>{busy ? "Membuka..." : "Buka Brankas"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(true);
                  setError(null);
                }}
                className="w-full text-center text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Lupa PIN? Pulihkan pakai Recovery Key
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-3">
              <input
                type="text"
                required
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="CTN-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs font-mono uppercase"
              />
              <input
                type="password"
                required
                minLength={4}
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value)}
                placeholder="Buat Master PIN Baru"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
              >
                {busy ? "Memulihkan..." : "Reset PIN & Buka Brankas"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(false);
                  setError(null);
                }}
                className="w-full text-center text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Kembali ke Login PIN
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // 4. UNLOCKED VAULT WORKSPACE
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Brankas Password
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" /> E2E Unlocked · Auto-lock 5m
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Terenkripsi AES-256-GCM di browser. Tidak pernah dikirim ke AI atau Telegram.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={lockVault}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Kunci</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Simpan Akun</span>
          </button>
        </div>
      </div>

      {/* Local-only Search */}
      <div className="relative">
        <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari layanan atau username (pencarian lokal di memori browser)..."
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-10 pr-4 py-2.5 text-xs focus:border-[var(--border-strong)] focus:outline-none"
        />
      </div>

      {/* Credentials List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
          Belum ada akun tersimpan di Brankas. Klik <strong>Simpan Akun</strong> atau gunakan <strong>Quick Paste Lokal</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredItems.map((it) => {
            const revealed = revealedIds.has(it.id);
            return (
              <div
                key={it.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                      <KeyRound className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {it.service}
                      </div>
                      <div className="truncate text-xs text-[var(--text-muted)]">
                        {it.username || "Tanpa username"}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCredential(it.id)}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Password Box */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                  <code className="truncate text-xs font-mono">
                    {revealed ? it.password : "••••••••••••••••"}
                  </code>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(it.id)) next.delete(it.id);
                          else next.add(it.id);
                          return next;
                        })
                      }
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                      title={revealed ? "Sembunyikan" : "Tampilkan"}
                    >
                      {revealed ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(`pass-${it.id}`, it.password)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--border-subtle)] cursor-pointer"
                    >
                      {copiedId === `pass-${it.id}` ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          <span>Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  {it.username ? (
                    <button
                      type="button"
                      onClick={() => copyText(`user-${it.id}`, it.username)}
                      className="hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {copiedId === `user-${it.id}`
                        ? "✓ Username disalin"
                        : "Copy username"}
                    </button>
                  ) : (
                    <span />
                  )}
                  {it.url && (
                    <a
                      href={it.url.startsWith("http") ? it.url : `https://${it.url}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-600 dark:text-sky-400 hover:underline truncate max-w-[160px]"
                    >
                      {it.url}
                    </a>
                  )}
                </div>

                {it.notes && (
                  <p className="text-[11px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)]/70 pt-2">
                    {it.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Credential Modal with Local Regex Quick Paste */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Simpan Akun Baru (E2E)</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Local Regex Quick Paste (ZERO AI!) */}
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/6 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                <span className="inline-flex items-center gap-1.5">
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Quick Paste Lokal (Regex di Browser · 0% AI)
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={quickPasteText}
                  onChange={(e) => setQuickPasteText(e.target.value)}
                  placeholder="Contoh: figma faiz@gmail.com Rahasia123!"
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 sm:py-1.5 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleApplyQuickPaste}
                  className="rounded-lg bg-amber-500/20 px-3 py-2 sm:py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
                >
                  Pecah Lokal
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveCredential} className="space-y-3">
              <input
                type="text"
                required
                value={formService}
                onChange={(e) => setFormService(e.target.value)}
                placeholder="Nama Layanan / Akun (misal: Portal Kampus, Figma, Wi-Fi Kost)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={formUser}
                  onChange={(e) => setFormUser(e.target.value)}
                  placeholder="Email / Username / NIM"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="URL Website (opsional)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={formPass}
                  onChange={(e) => setFormPass(e.target.value)}
                  placeholder="Password / PIN"
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setFormPass(generateStrongPassword(18))}
                  title="Generate password kuat acak"
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Generate</span>
                </button>
              </div>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Catatan tambahan / kode backup 2FA (opsional)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-50 cursor-pointer"
              >
                {busy ? "Mengenkripsi..." : "Enkripsi & Simpan ke Brankas"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
