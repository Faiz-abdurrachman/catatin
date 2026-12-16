"use client";

import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  MapPin,
  Plus,
  User,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { DAY_NAMES_ID } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { cn, formatWIBDate, getWIBParts } from "@/lib/utils";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

const ORDERED_DAYS = [1, 2, 3, 4, 5, 6, 0]; // Senin -> Minggu

export function ScheduleView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { updateEntry, createQuickEntry } = useCatatin();
  const todayWib = getWIBParts(new Date());
  const [selectedDay, setSelectedDay] = useState<number>(todayWib.dayOfWeek);
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Quick add form
  const [kind, setKind] = useState<"recurring_class" | "deadline" | "one_time_event">(
    "recurring_class"
  );
  const [title, setTitle] = useState("");
  const [dayOfWeek, setDayOfWeek] = useState(todayWib.dayOfWeek);
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("10:00");
  const [dueDate, setDueDate] = useState(`${todayWib.dateKey}T23:59`);
  const [location, setLocation] = useState("");
  const [instructor, setInstructor] = useState("");

  const recurringClasses = useMemo(
    () =>
      entries
        .filter((e) => e.schedule?.schedule_kind === "recurring_class")
        .sort((a, b) =>
          (a.schedule?.start_time || "99:99").localeCompare(
            b.schedule?.start_time || "99:99"
          )
        ),
    [entries]
  );

  const dayClasses = useMemo(
    () =>
      recurringClasses.filter((e) => e.schedule?.day_of_week === selectedDay),
    [recurringClasses, selectedDay]
  );

  const deadlinesAndEvents = useMemo(
    () =>
      entries
        .filter((e) => e.schedule && e.schedule.schedule_kind !== "recurring_class")
        .sort(
          (a, b) =>
            Number(a.schedule?.is_completed) - Number(b.schedule?.is_completed) ||
            new Date(a.schedule?.due_at || a.occurred_at).getTime() -
              new Date(b.schedule?.due_at || b.occurred_at).getTime()
        ),
    [entries]
  );

  const toggleDone = async (entry: CatatinEntry) => {
    if (!entry.schedule) return;
    await updateEntry(entry.id, {
      schedule: {
        ...entry.schedule,
        is_completed: !entry.schedule.is_completed,
      },
    });
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const dueIso =
      kind === "recurring_class"
        ? new Date().toISOString()
        : new Date(`${dueDate}:00+07:00`).toISOString();

    await createQuickEntry({
      temp_id: `sch-${Date.now()}`,
      category_slug: category.slug,
      title: title.trim(),
      content_md: location ? `Lokasi: ${location}` : "",
      occurred_at: dueIso,
      tags: [kind === "recurring_class" ? "kuliah" : kind],
      metadata: {},
      schedule: {
        schedule_kind: kind,
        day_of_week: kind === "recurring_class" ? dayOfWeek : null,
        start_time: kind === "recurring_class" ? startTime : null,
        end_time: kind === "recurring_class" ? endTime : null,
        due_at: kind === "recurring_class" ? null : dueIso,
        location: location.trim(),
        instructor: instructor.trim(),
        is_completed: false,
      },
      attach_media_indices: [],
    });

    setTitle("");
    setLocation("");
    setInstructor("");
    setAddOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Jadwal & Deadline
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Jadwal kuliah mingguan + deadline tugas (otomatis diingatkan Telegram jam 06:30 WIB).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Tambah Jadwal</span>
        </button>
      </div>

      {/* Weekly Recurring Class Selector */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Jadwal Pelajaran / Kuliah Mingguan
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Hari ini: <strong className="text-[var(--text-primary)]">{DAY_NAMES_ID[todayWib.dayOfWeek]}</strong>
          </span>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {ORDERED_DAYS.map((d) => {
            const count = recurringClasses.filter(
              (c) => c.schedule?.day_of_week === d
            ).length;
            const active = selectedDay === d;
            const isToday = todayWib.dayOfWeek === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={cn(
                  "shrink-0 rounded-xl border px-3 sm:px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap",
                  active
                    ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                )}
              >
                <span className="sm:hidden">{DAY_NAMES_ID[d].slice(0, 3)}</span>
                <span className="hidden sm:inline">{DAY_NAMES_ID[d]}</span>
                {isToday && (
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                )}
                {count > 0 && (
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {dayClasses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-8 text-center text-xs text-[var(--text-muted)]">
            Tidak ada kelas rutin di hari {DAY_NAMES_ID[selectedDay]}.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {dayClasses.map((entry) => (
              <div
                key={entry.id}
                onClick={() => setSelectedEntry(entry)}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 px-2 py-0.5 text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                    <Clock className="h-3 w-3" />
                    {[entry.schedule?.start_time, entry.schedule?.end_time]
                      .filter(Boolean)
                      .join(" – ") || "Jam belum diisi"}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {DAY_NAMES_ID[entry.schedule?.day_of_week ?? 1]}
                  </span>
                </div>
                <h3 className="text-sm font-semibold">{entry.title}</h3>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                  {entry.schedule?.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      {entry.schedule.location}
                    </span>
                  )}
                  {entry.schedule?.instructor && (
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      {entry.schedule.instructor}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Deadlines & One-time Events */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Deadline Tugas & Perubahan Agenda ({deadlinesAndEvents.length})
        </h2>

        {deadlinesAndEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-8 text-center text-xs text-[var(--text-muted)]">
            Belum ada deadline tugas atau perubahan jadwal.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {deadlinesAndEvents.map((entry) => {
              const done = Boolean(entry.schedule?.is_completed);
              return (
                <div
                  key={entry.id}
                  className="flex items-start gap-3 px-4 py-3.5 hover:bg-[var(--bg-subtle)]/40"
                >
                  <button
                    type="button"
                    onClick={() => toggleDone(entry)}
                    className="mt-0.5 text-[var(--text-muted)] hover:text-indigo-500 cursor-pointer"
                  >
                    {done ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div
                    className="min-w-0 flex-1 cursor-pointer"
                    onClick={() => setSelectedEntry(entry)}
                  >
                    <div
                      className={cn(
                        "text-sm font-medium",
                        done && "line-through text-[var(--text-muted)]"
                      )}
                    >
                      {entry.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                          entry.schedule?.schedule_kind === "deadline"
                            ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                        )}
                      >
                        {entry.schedule?.schedule_kind === "deadline"
                          ? "Deadline"
                          : "Agenda"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        {formatWIBDate(entry.schedule?.due_at || entry.occurred_at, {
                          withTime: true,
                          short: true,
                        })}
                      </span>
                      {entry.schedule?.location && (
                        <span>· {entry.schedule.location}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Add Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleQuickAdd}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Tambah Jadwal / Deadline</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["recurring_class", "Kelas Rutin"],
                  ["deadline", "Deadline"],
                  ["one_time_event", "Agenda"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-xl border py-2 text-xs font-medium cursor-pointer",
                    kind === k
                      ? "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                      : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === "recurring_class"
                  ? "Nama Mata Kuliah / Pelajaran"
                  : "Nama Tugas / Agenda"
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
            {kind === "recurring_class" ? (
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs"
                >
                  {ORDERED_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {DAY_NAMES_ID[d]}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-2 text-xs font-mono"
                />
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-2 text-xs font-mono"
                />
              </div>
            ) : (
              <input
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ruang / Lokasi"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="Dosen / Pengajar"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Jadwal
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
