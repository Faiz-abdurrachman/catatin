"use client";

import {
  CalendarDays,
  Check,
  Code2,
  Dumbbell,
  ExternalLink,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { COLOR_STYLES, DAY_NAMES_ID, FINANCE_SUBCATEGORIES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { GymExercise, TriagePreviewItem } from "@/lib/types";
import {
  calculateEstimated1RM,
  cn,
  formatIDR,
  normalizeExerciseName,
  toLocalDateTimeInputValue,
} from "@/lib/utils";

const SKILL_TOPIC_OPTIONS = [
  "Vibe Coding",
  "AI Tools",
  "Web3",
  "Dev",
  "Design",
  "Knowledge",
] as const;

export function PreviewStagingModal({
  onCommitted,
}: {
  onCommitted?: (msg: string) => void;
}) {
  const {
    activePreviewBatch,
    setActivePreviewBatch,
    categories,
    wallets,
    commitBatch,
    discardBatch,
  } = useCatatin();

  const [items, setItems] = useState<TriagePreviewItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (activePreviewBatch) {
      setItems(activePreviewBatch.ai_preview_json || []);
      setError(null);
      const missingPaths = (activePreviewBatch.raw_media || [])
        .filter(
          (m) =>
            !m.url && m.storage_path && !m.storage_path.startsWith("local/")
        )
        .map((m) => m.storage_path);
      if (missingPaths.length > 0) {
        let cancelled = false;
        fetch("/api/media/sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: missingPaths }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!cancelled && data?.urls) {
              setSignedUrls((prev) => ({ ...prev, ...data.urls }));
            }
          })
          .catch(() => {});
        return () => {
          cancelled = true;
        };
      }
    }
  }, [activePreviewBatch]);

  if (!activePreviewBatch) return null;

  const updateItem = (
    idx: number,
    updater: (prev: TriagePreviewItem) => TriagePreviewItem
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? updater(it) : it)));
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCommitAll = async () => {
    if (items.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await commitBatch(activePreviewBatch, items);
      const prNote =
        res.newPrNames.length > 0
          ? ` 🏆 NEW PR: ${res.newPrNames.join(", ")}!`
          : "";
      onCommitted?.(
        `Berhasil menyimpan ${res.committedCount} catatan ke kategori masing-masing.${prNote}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = async () => {
    await discardBatch(activePreviewBatch.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight">
                Preview Hasil Pilahan AI ({items.length} catatan)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Cek sekilas atau edit cepat, lalu klik Simpan Semua.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActivePreviewBatch(null)}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--text-muted)]">
              Semua kartu dihapus dari preview.
            </div>
          ) : (
            items.map((item, idx) => {
              const matchedCat =
                categories.find((c) => c.slug === item.category_slug) ||
                categories[0];
              const colorStyle =
                COLOR_STYLES[matchedCat?.color || "slate"] || COLOR_STYLES.slate;

              return (
                <div
                  key={item.temp_id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
                >
                  {/* Top Row: Category Selector + Date + Remove */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={item.category_slug}
                        onChange={(e) => {
                          const newSlug = e.target.value;
                          updateItem(idx, (prev) => ({
                            ...prev,
                            category_slug: newSlug,
                            approve_new_category: false,
                            finance:
                              newSlug === "keuangan" && !prev.finance
                                ? {
                                    tx_type: "expense",
                                    amount_idr: 0,
                                    wallet_name: wallets[0]?.name || "QRIS / GoPay",
                                    sub_category: "Lainnya",
                                    merchant: prev.title,
                                  }
                                : prev.finance,
                            gym:
                              newSlug === "gym" && !prev.gym
                                ? {
                                    split_name: "Workout",
                                    total_volume: 0,
                                    exercises: [
                                      {
                                        exercise_name: "Latihan",
                                        normalized_name: "latihan",
                                        sets: 3,
                                        reps: 10,
                                        weight_kg: 0,
                                        estimated_1rm: 0,
                                        is_pr: false,
                                      },
                                    ],
                                  }
                                : prev.gym,
                            schedule:
                              newSlug === "jadwal" && !prev.schedule
                                ? {
                                    schedule_kind: "one_time_event",
                                    is_completed: false,
                                  }
                                : prev.schedule,
                          }));
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer focus:outline-none",
                          colorStyle.badge
                        )}
                      >
                        {categories.map((c) => (
                          <option
                            key={c.id}
                            value={c.slug}
                            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          >
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <input
                        type="datetime-local"
                        value={toLocalDateTimeInputValue(item.occurred_at)}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const iso = new Date(`${e.target.value}:00+07:00`).toISOString();
                          updateItem(idx, (prev) => ({ ...prev, occurred_at: iso }));
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-2 py-1 text-xs font-mono text-[var(--text-secondary)]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      title="Hapus kartu ini"
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* 1-Tap Category Quick Override Pills */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {categories
                      .filter((c) => c.is_system)
                      .map((c) => {
                        const active = item.category_slug === c.slug;
                        const cStyle = COLOR_STYLES[c.color] || COLOR_STYLES.slate;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              updateItem(idx, (prev) => ({
                                ...prev,
                                category_slug: c.slug,
                                approve_new_category: false,
                                metadata:
                                  c.slug === "lomba"
                                    ? {
                                        competition_status: "wishlist",
                                        ...prev.metadata,
                                      }
                                    : c.slug === "skills"
                                      ? {
                                          topic: "Knowledge",
                                          collection_status: "wishlist",
                                          ...prev.metadata,
                                        }
                                      : prev.metadata,
                                finance:
                                  c.slug === "keuangan" && !prev.finance
                                    ? {
                                        tx_type: "expense",
                                        amount_idr: 0,
                                        wallet_name:
                                          wallets[0]?.name || "QRIS / GoPay",
                                        sub_category: "Lainnya",
                                        merchant: prev.title,
                                      }
                                    : prev.finance,
                                gym:
                                  c.slug === "gym" && !prev.gym
                                    ? {
                                        split_name: "Workout",
                                        total_volume: 0,
                                        exercises: [
                                          {
                                            exercise_name: "Latihan",
                                            normalized_name: "latihan",
                                            sets: 3,
                                            reps: 10,
                                            weight_kg: 0,
                                            estimated_1rm: 0,
                                            is_pr: false,
                                          },
                                        ],
                                      }
                                    : prev.gym,
                                schedule:
                                  c.slug === "jadwal" && !prev.schedule
                                    ? {
                                        schedule_kind: "one_time_event",
                                        is_completed: false,
                                      }
                                    : prev.schedule,
                              }))
                            }
                            className={cn(
                              "shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium cursor-pointer transition-colors",
                              active
                                ? cStyle.badge
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            )}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                  </div>

                  {/* Attached Poster / Image Thumbnail Preview */}
                  {(() => {
                    const attachedImgs = (item.attach_media_indices || [])
                      .map((mIdx) => activePreviewBatch.raw_media?.[mIdx])
                      .filter(
                        (m): m is NonNullable<typeof m> =>
                          Boolean(m && m.media_type === "image")
                      )
                      .map((m) => ({
                        ...m,
                        resolvedUrl: m.url || signedUrls[m.storage_path],
                      }))
                      .filter((m) => Boolean(m.resolvedUrl));
                    if (attachedImgs.length === 0) return null;
                    return (
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                        {attachedImgs.map((img) => (
                          <div
                            key={img.storage_path}
                            className="relative shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                          >
                            <img
                              src={img.resolvedUrl}
                              alt={img.file_name || "Poster"}
                              className="h-24 w-24 object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {/* AI Suggested New Custom Category Callout */}
                  {item.suggested_category && (
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-xs">
                      <span className="text-teal-800 dark:text-teal-200">
                        ✨ AI mengusulkan kategori custom baru:{" "}
                        <strong>{item.suggested_category.name}</strong> (template{" "}
                        {item.suggested_category.template_type})
                      </span>
                      <input
                        type="checkbox"
                        checked={item.approve_new_category !== false}
                        onChange={(e) =>
                          updateItem(idx, (prev) => ({
                            ...prev,
                            approve_new_category: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-teal-600 cursor-pointer"
                      />
                    </label>
                  )}

                  {/* Title */}
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) =>
                      updateItem(idx, (prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-subtle)] focus:border-[var(--border-strong)] focus:bg-[var(--bg-subtle)]/40 focus:outline-none"
                  />

                  {/* Structured Finance Quick Editor */}
                  {item.category_slug === "keuangan" && item.finance && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Tipe
                        </label>
                        <select
                          value={item.finance.tx_type}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              finance: prev.finance
                                ? {
                                    ...prev.finance,
                                    tx_type: e.target.value as "expense" | "income",
                                  }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          <option value="expense">Pengeluaran</option>
                          <option value="income">Pemasukan</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Nominal (Rp)
                        </label>
                        <input
                          type="number"
                          value={item.finance.amount_idr}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              finance: prev.finance
                                ? { ...prev.finance, amount_idr: Number(e.target.value || 0) }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Dompet
                        </label>
                        <select
                          value={item.finance.wallet_name}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              finance: prev.finance
                                ? { ...prev.finance, wallet_name: e.target.value }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          {wallets.map((w) => (
                            <option key={w.id} value={w.name}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Pos
                        </label>
                        <select
                          value={item.finance.sub_category}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              finance: prev.finance
                                ? { ...prev.finance, sub_category: e.target.value }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          {FINANCE_SUBCATEGORIES.map((sc) => (
                            <option key={sc} value={sc}>
                              {sc}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2 sm:col-span-4 flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-300 pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Wallet className="h-3 w-3" />
                          {item.finance.tx_type === "income" ? "Masuk" : "Keluar"}:{" "}
                          <strong className="font-mono">
                            {formatIDR(item.finance.amount_idr)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Structured Gym Quick Editor */}
                  {item.category_slug === "gym" && item.gym && (
                    <div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-700 dark:text-orange-300">
                          <Dumbbell className="h-3.5 w-3.5" />
                          {item.gym.split_name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(idx, (prev) => {
                              if (!prev.gym) return prev;
                              const nextEx: GymExercise = {
                                exercise_name: "Gerakan Baru",
                                normalized_name: "gerakan baru",
                                sets: 3,
                                reps: 10,
                                weight_kg: 20,
                                estimated_1rm: calculateEstimated1RM(20, 10),
                                is_pr: false,
                              };
                              return {
                                ...prev,
                                gym: {
                                  ...prev.gym,
                                  exercises: [...prev.gym.exercises, nextEx],
                                },
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Tambah Gerakan
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {item.gym.exercises.map((ex, exIdx) => (
                          <div
                            key={exIdx}
                            className="grid grid-cols-12 gap-1.5 items-center"
                          >
                            <input
                              type="text"
                              value={ex.exercise_name}
                              onChange={(e) =>
                                updateItem(idx, (prev) => {
                                  if (!prev.gym) return prev;
                                  const nextList = prev.gym.exercises.map((x, j) =>
                                    j === exIdx
                                      ? {
                                          ...x,
                                          exercise_name: e.target.value,
                                          normalized_name: normalizeExerciseName(
                                            e.target.value
                                          ),
                                        }
                                      : x
                                  );
                                  return { ...prev, gym: { ...prev.gym, exercises: nextList } };
                                })
                              }
                              className="col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                              placeholder="Nama gerakan"
                            />
                            <input
                              type="number"
                              value={ex.sets}
                              onChange={(e) =>
                                updateItem(idx, (prev) => {
                                  if (!prev.gym) return prev;
                                  const nextList = prev.gym.exercises.map((x, j) =>
                                    j === exIdx ? { ...x, sets: Number(e.target.value || 1) } : x
                                  );
                                  return { ...prev, gym: { ...prev.gym, exercises: nextList } };
                                })
                              }
                              className="col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 text-xs font-mono text-center"
                              title="Sets"
                            />
                            <input
                              type="number"
                              value={ex.reps}
                              onChange={(e) =>
                                updateItem(idx, (prev) => {
                                  if (!prev.gym) return prev;
                                  const reps = Number(e.target.value || 1);
                                  const nextList = prev.gym.exercises.map((x, j) =>
                                    j === exIdx
                                      ? {
                                          ...x,
                                          reps,
                                          estimated_1rm: calculateEstimated1RM(x.weight_kg, reps),
                                        }
                                      : x
                                  );
                                  return { ...prev, gym: { ...prev.gym, exercises: nextList } };
                                })
                              }
                              className="col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 text-xs font-mono text-center"
                              title="Reps"
                            />
                            <div className="col-span-3 flex items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                value={ex.weight_kg}
                                onChange={(e) =>
                                  updateItem(idx, (prev) => {
                                    if (!prev.gym) return prev;
                                    const w = Number(e.target.value || 0);
                                    const nextList = prev.gym.exercises.map((x, j) =>
                                      j === exIdx
                                        ? {
                                            ...x,
                                            weight_kg: w,
                                            estimated_1rm: calculateEstimated1RM(w, x.reps),
                                          }
                                        : x
                                    );
                                    return { ...prev, gym: { ...prev.gym, exercises: nextList } };
                                  })
                                }
                                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 text-xs font-mono text-center"
                                title="Beban (kg)"
                              />
                              <span className="text-[10px] text-[var(--text-muted)]">kg</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-[var(--text-muted)] inline-flex items-center gap-1">
                        <Trophy className="h-3 w-3 text-amber-500" />
                        Deteksi PR otomatis berjalan saat kamu klik Simpan Semua.
                      </p>
                    </div>
                  )}

                  {/* Structured Schedule Quick Editor */}
                  {item.category_slug === "jadwal" && item.schedule && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-2.5">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Jenis
                        </label>
                        <select
                          value={item.schedule.schedule_kind}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              schedule: prev.schedule
                                ? {
                                    ...prev.schedule,
                                    schedule_kind: e.target.value as
                                      | "recurring_class"
                                      | "one_time_event"
                                      | "deadline",
                                  }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          <option value="recurring_class">Kelas Mingguan</option>
                          <option value="one_time_event">Event / Info</option>
                          <option value="deadline">Deadline Tugas</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Hari (Rutin)
                        </label>
                        <select
                          value={item.schedule.day_of_week ?? ""}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              schedule: prev.schedule
                                ? {
                                    ...prev.schedule,
                                    day_of_week:
                                      e.target.value === ""
                                        ? null
                                        : Number(e.target.value),
                                  }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          <option value="">—</option>
                          {DAY_NAMES_ID.map((d, dIdx) => (
                            <option key={d} value={dIdx}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Jam
                        </label>
                        <input
                          type="text"
                          value={item.schedule.start_time || ""}
                          placeholder="08:00"
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              schedule: prev.schedule
                                ? { ...prev.schedule, start_time: e.target.value }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Lokasi / Ruang
                        </label>
                        <input
                          type="text"
                          value={item.schedule.location || ""}
                          placeholder="Ruang 401"
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              schedule: prev.schedule
                                ? { ...prev.schedule, location: e.target.value }
                                : null,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-4 text-[11px] text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        Terhubung ke Telegram Morning Brief 06:30 WIB.
                      </div>
                    </div>
                  )}

                  {/* Structured Competition (Lomba) Quick Editor */}
                  {item.category_slug === "lomba" && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-2.5">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Penyelenggara
                        </label>
                        <input
                          type="text"
                          value={String(item.metadata?.organizer || "")}
                          placeholder="@penyelenggara"
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                organizer: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Deadline
                        </label>
                        <input
                          type="date"
                          value={String(item.metadata?.deadline || "").slice(0, 10)}
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                deadline: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Format
                        </label>
                        <input
                          type="text"
                          value={String(item.metadata?.format || "")}
                          placeholder="Online / Offline"
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                format: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Hadiah
                        </label>
                        <input
                          type="text"
                          value={String(item.metadata?.prize || "")}
                          placeholder="Total Rp / $"
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                prize: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          URL Post / Link Daftar
                        </label>
                        <input
                          type="url"
                          value={String(
                            item.metadata?.register_url || item.metadata?.url || ""
                          )}
                          placeholder="https://..."
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                ...(prev.metadata?.register_url
                                  ? { register_url: e.target.value }
                                  : { url: e.target.value }),
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-3 flex items-center justify-between text-[11px] text-amber-700 dark:text-amber-300">
                        <span className="inline-flex items-center gap-1">
                          <Trophy className="h-3 w-3" />
                          Countdown otomatis aktif di tab Lomba.
                        </span>
                        {typeof item.metadata?.url === "string" &&
                          item.metadata.url.startsWith("http") && (
                            <a
                              href={item.metadata.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 underline"
                            >
                              Post <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                      </div>
                    </div>
                  )}

                  {/* Structured Skills & Vibe Coding Quick Editor */}
                  {item.category_slug === "skills" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-teal-500/20 bg-teal-500/5 p-2.5">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          Topik
                        </label>
                        <select
                          value={
                            SKILL_TOPIC_OPTIONS.includes(
                              String(item.metadata?.topic || "Knowledge") as (typeof SKILL_TOPIC_OPTIONS)[number]
                            )
                              ? String(item.metadata?.topic || "Knowledge")
                              : "Knowledge"
                          }
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                topic: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        >
                          {SKILL_TOPIC_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          URL Sumber
                        </label>
                        <input
                          type="url"
                          value={String(item.metadata?.url || "")}
                          placeholder="https://..."
                          onChange={(e) =>
                            updateItem(idx, (prev) => ({
                              ...prev,
                              metadata: {
                                ...prev.metadata,
                                url: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3 text-[11px] text-teal-700 dark:text-teal-300 inline-flex items-center gap-1">
                        <Code2 className="h-3 w-3" />
                        Tersimpan di Skills & Vibe Coding
                        {item.metadata?.sender ? ` · ${String(item.metadata.sender)}` : ""}
                      </div>
                    </div>
                  )}

                  {/* Content Markdown */}
                  <textarea
                    rows={2}
                    value={item.content_md}
                    onChange={(e) =>
                      updateItem(idx, (prev) => ({
                        ...prev,
                        content_md: e.target.value,
                      }))
                    }
                    className="w-full resize-none rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-subtle)]/30 px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-secondary)] focus:border-[var(--border-strong)] focus:outline-none"
                  />

                  {item.extracted_text && (
                    <div className="rounded-lg bg-[var(--bg-subtle)]/60 px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
                      <strong>Transkrip / OCR:</strong> {item.extracted_text}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 safe-pb">
          <button
            type="button"
            onClick={handleDiscard}
            disabled={saving}
            className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            Buang Draft
          </button>
          <button
            type="button"
            onClick={handleCommitAll}
            disabled={saving || items.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>Simpan Semua ({items.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
