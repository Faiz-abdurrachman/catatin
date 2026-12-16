"use client";

import { Dumbbell, Flame, Plus, Trash2, Trophy, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category, GymExercise } from "@/lib/types";
import {
  calculateEstimated1RM,
  cn,
  formatWIBDate,
  normalizeExerciseName,
} from "@/lib/utils";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

export function GymView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { createQuickEntry } = useCatatin();
  const [selectedExerciseNorm, setSelectedExerciseNorm] = useState<string | null>(
    null
  );
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Manual quick log state
  const [splitName, setSplitName] = useState("Push Day");
  const [rows, setRows] = useState<
    { name: string; sets: number; reps: number; weight: number }[]
  >([{ name: "Bench Press", sets: 3, reps: 8, weight: 60 }]);

  // Compute Personal Record (PR) board per exercise
  const prBoard = useMemo(() => {
    const map = new Map<
      string,
      {
        norm: string;
        name: string;
        maxWeight: number;
        best1RM: number;
        sessionsCount: number;
        lastDate: string;
      }
    >();

    for (const e of entries) {
      for (const ex of e.gym?.exercises || []) {
        const norm = ex.normalized_name || normalizeExerciseName(ex.exercise_name);
        const prev = map.get(norm);
        if (!prev) {
          map.set(norm, {
            norm,
            name: ex.exercise_name,
            maxWeight: ex.weight_kg,
            best1RM: ex.estimated_1rm,
            sessionsCount: 1,
            lastDate: e.occurred_at,
          });
        } else {
          prev.sessionsCount += 1;
          if (ex.weight_kg > prev.maxWeight) prev.maxWeight = ex.weight_kg;
          if (ex.estimated_1rm > prev.best1RM) prev.best1RM = ex.estimated_1rm;
        }
      }
    }

    return [...map.values()].sort((a, b) => b.maxWeight - a.maxWeight);
  }, [entries]);

  const filteredSessions = useMemo(() => {
    if (!selectedExerciseNorm) return entries;
    return entries.filter((e) =>
      e.gym?.exercises.some(
        (x) =>
          (x.normalized_name || normalizeExerciseName(x.exercise_name)) ===
          selectedExerciseNorm
      )
    );
  }, [entries, selectedExerciseNorm]);

  const handleQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = rows.filter((r) => r.name.trim());
    if (valid.length === 0) return;

    const exercises: GymExercise[] = valid.map((r, i) => ({
      exercise_name: r.name.trim(),
      normalized_name: normalizeExerciseName(r.name),
      sets: Math.max(1, r.sets),
      reps: Math.max(1, r.reps),
      weight_kg: Math.max(0, r.weight),
      estimated_1rm: calculateEstimated1RM(r.weight, r.reps),
      is_pr: false,
      sort_order: i,
    }));

    const totalVol = exercises.reduce(
      (s, x) => s + x.sets * x.reps * x.weight_kg,
      0
    );

    await createQuickEntry({
      temp_id: `gym-${Date.now()}`,
      category_slug: category.slug,
      title: `${splitName} — ${exercises.map((x) => x.exercise_name).join(", ")}`.slice(
        0,
        72
      ),
      content_md: exercises
        .map((x) => `- ${x.exercise_name}: ${x.sets}×${x.reps} @ ${x.weight_kg} kg`)
        .join("\n"),
      occurred_at: new Date().toISOString(),
      tags: ["gym", splitName.toLowerCase().split(" ")[0]],
      metadata: {},
      gym: {
        split_name: splitName,
        total_volume: Math.round(totalVol),
        exercises,
      },
      attach_media_indices: [],
    });

    setAddOpen(false);
    setRows([{ name: "Bench Press", sets: 3, reps: 8, weight: 60 }]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Gym & Latihan</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Log gerakan, set, reps, beban, dan deteksi PR (Personal Record) otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Log Latihan</span>
        </button>
      </div>

      {/* Personal Record (PR) Board */}
      {prBoard.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              Personal Records (Klik gerakan untuk filter histori)
            </span>
            {selectedExerciseNorm && (
              <button
                type="button"
                onClick={() => setSelectedExerciseNorm(null)}
                className="text-xs text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                Reset filter
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {prBoard.slice(0, 8).map((pr) => {
              const active = selectedExerciseNorm === pr.norm;
              return (
                <button
                  key={pr.norm}
                  type="button"
                  onClick={() =>
                    setSelectedExerciseNorm(active ? null : pr.norm)
                  }
                  className={cn(
                    "rounded-2xl border p-3.5 text-left transition-all cursor-pointer",
                    active
                      ? "border-orange-500 bg-orange-500/8"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="truncate text-xs font-medium text-[var(--text-secondary)]">
                    {pr.name}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="text-lg font-bold font-mono tabular-nums">
                      {pr.maxWeight} kg
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">
                      1RM ~{pr.best1RM}kg
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                    {pr.sessionsCount} sesi tercatat
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sessions Feed */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
          Belum ada sesi latihan. Lempar log gym kayak &ldquo;bench press 65kg 3x8&rdquo; di Brain Dump!
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((entry) => {
            const g = entry.gym;
            const hasPr = g?.exercises.some((x) => x.is_pr);
            return (
              <div
                key={entry.id}
                onClick={() => setSelectedEntry(entry)}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)] cursor-pointer"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-orange-500/12 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:text-orange-300">
                      <Dumbbell className="h-3.5 w-3.5" />
                      {g?.split_name || "Workout"}
                    </span>
                    {hasPr && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        <Trophy className="h-3 w-3" /> NEW PR
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    {g && g.total_volume > 0 && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Flame className="h-3.5 w-3.5 text-orange-500" />
                        {new Intl.NumberFormat("id-ID").format(g.total_volume)} kg vol
                      </span>
                    )}
                    <span>{formatWIBDate(entry.occurred_at, { short: true })}</span>
                  </div>
                </div>

                {g && g.exercises.length > 0 && (
                  <div className="divide-y divide-[var(--border-subtle)]/70 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
                    {g.exercises.map((ex, i) => (
                      <div
                        key={ex.id || i}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium truncate">
                            {ex.exercise_name}
                          </span>
                          {ex.is_pr && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                              PR
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums shrink-0 text-[var(--text-secondary)]">
                          <span>
                            {ex.sets} × {ex.reps}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)] min-w-[54px] text-right">
                            {ex.weight_kg} kg
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {entry.content_md && (
                  <p className="mt-2.5 text-xs text-[var(--text-secondary)] line-clamp-2">
                    {entry.content_md}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Quick Gym Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleQuickLog}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Log Sesi Gym Baru</h3>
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
              value={splitName}
              onChange={(e) => setSplitName(e.target.value)}
              placeholder="Split (Push Day, Pull Day, Leg Day, Upper)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
            <div className="space-y-2.5 max-h-[45vh] overflow-y-auto">
              <div className="hidden sm:grid grid-cols-12 gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)] px-1">
                <span className="col-span-5">Gerakan</span>
                <span className="col-span-2 text-center">Set</span>
                <span className="col-span-2 text-center">Reps</span>
                <span className="col-span-2 text-center">Kg</span>
                <span className="col-span-1" />
              </div>
              {rows.map((r, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-canvas)]/50 p-2.5 sm:p-0 sm:border-0 sm:bg-transparent space-y-2 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-1.5 sm:items-center"
                >
                  <div className="flex items-center gap-2 sm:col-span-5">
                    <input
                      type="text"
                      required
                      value={r.name}
                      placeholder="Nama gerakan (misal: Bench Press)"
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 sm:py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) =>
                          prev.length > 1 ? prev.filter((_, j) => j !== i) : prev
                        )
                      }
                      className="sm:hidden p-1.5 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:contents">
                    <label className="sm:col-span-2 block">
                      <span className="sm:hidden block text-[10px] text-[var(--text-muted)] mb-0.5">
                        Set
                      </span>
                      <input
                        type="number"
                        value={r.sets}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, j) =>
                              j === i ? { ...x, sets: Number(e.target.value || 1) } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-2 sm:py-1.5 text-xs font-mono text-center"
                      />
                    </label>
                    <label className="sm:col-span-2 block">
                      <span className="sm:hidden block text-[10px] text-[var(--text-muted)] mb-0.5">
                        Reps
                      </span>
                      <input
                        type="number"
                        value={r.reps}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, j) =>
                              j === i ? { ...x, reps: Number(e.target.value || 1) } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-2 sm:py-1.5 text-xs font-mono text-center"
                      />
                    </label>
                    <label className="sm:col-span-2 block">
                      <span className="sm:hidden block text-[10px] text-[var(--text-muted)] mb-0.5">
                        Kg
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        value={r.weight}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, j) =>
                              j === i ? { ...x, weight: Number(e.target.value || 0) } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-2 sm:py-1.5 text-xs font-mono text-center"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) =>
                        prev.length > 1 ? prev.filter((_, j) => j !== i) : prev
                      )
                    }
                    className="hidden sm:flex sm:col-span-1 text-[var(--text-muted)] hover:text-rose-500 justify-center cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    { name: "", sets: 3, reps: 10, weight: 20 },
                  ])
                }
                className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                + Tambah Gerakan
              </button>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Sesi & Cek PR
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
