"use client";

import {
  ArrowRight,
  CalendarDays,
  Dumbbell,
  Inbox,
  Sparkles,
  Trophy,
  Utensils,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { CaptureBar } from "@/components/capture/CaptureBar";
import { CategoryIcon } from "@/components/ui/CategoryIcon";

const EntryDetailDrawer = dynamic(
  () =>
    import("@/components/categories/EntryDetailDrawer").then(
      (m) => m.EntryDetailDrawer
    ),
  { ssr: false }
);
import { COLOR_STYLES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry } from "@/lib/types";
import {
  cn,
  formatCompactIDR,
  formatWIBDate,
  getWIBParts,
} from "@/lib/utils";

function HomeContent() {
  const searchParams = useSearchParams();
  const sharedText = searchParams.get("sharedText") || "";
  const shareBatch = searchParams.get("shareBatch") || "";
  const autoAnalyze = searchParams.get("autoAnalyze") === "1";
  const {
    loading,
    categories,
    entries,
    pendingBatches,
    setActivePreviewBatch,
  } = useCatatin();

  const [notice, setNotice] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);

  const wib = getWIBParts(new Date());
  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const stats = useMemo(() => {
    const monthFinance = entries.filter((e) => {
      if (!e.finance) return false;
      const p = getWIBParts(e.occurred_at);
      return p.year === wib.year && p.month === wib.month;
    });
    const expenseMonth = monthFinance
      .filter((e) => e.finance?.tx_type === "expense")
      .reduce((s, e) => s + (e.finance?.amount_idr || 0), 0);
    const incomeMonth = monthFinance
      .filter((e) => e.finance?.tx_type === "income")
      .reduce((s, e) => s + (e.finance?.amount_idr || 0), 0);

    const todayClasses = entries.filter(
      (e) =>
        e.schedule?.schedule_kind === "recurring_class" &&
        e.schedule.day_of_week === wib.dayOfWeek
    );
    const activeDeadlines = entries.filter(
      (e) => e.schedule?.schedule_kind === "deadline" && !e.schedule.is_completed
    );

    const gymSessions = entries.filter((e) => e.gym);
    const prCount = gymSessions.reduce(
      (s, e) => s + (e.gym?.exercises.filter((x) => x.is_pr).length || 0),
      0
    );

    return {
      expenseMonth,
      incomeMonth,
      todayClasses,
      activeDeadlines,
      latestGym: gymSessions[0] || null,
      prCount,
    };
  }, [entries, wib.dayOfWeek, wib.month, wib.year]);

  const entryCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    entries.forEach((e) =>
      map.set(e.category_id, (map.get(e.category_id) || 0) + 1)
    );
    return map;
  }, [entries]);

  return (
    <div className="space-y-7">
      {/* Minimalist Top Greeting */}
      <div className="space-y-1">
        <div className="text-xs font-mono text-[var(--text-muted)]">
          {new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(new Date())}
        </div>
        <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight">
          Mau catat apa hari ini?
        </h1>
      </div>

      {/* Zero-Friction Brain Dump Capture Bar */}
      <CaptureBar
        initialText={sharedText}
        shareBatchId={shareBatch}
        autoAnalyze={autoAnalyze}
        onSuccessMessage={(m) => setNotice(m)}
      />

      {notice && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          {notice}
        </div>
      )}

      {/* Pending Inbox Banner */}
      {pendingBatches.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Inbox className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Ada <strong>{pendingBatches.length} draft catatan</strong> menunggu
              konfirmasi 1-klik simpan.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActivePreviewBatch(pendingBatches[0])}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Review Sekarang
            </button>
            <Link
              href="/inbox"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline"
            >
              Lihat semua
            </Link>
          </div>
        </div>
      )}

      {/* Today's Glance Strip (Compact 3-card row on mobile, spacious on desktop) */}
      <section className="grid grid-cols-3 gap-2 sm:gap-3">
        <Link
          href="/c/keuangan"
          className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 transition-colors hover:border-[var(--border-strong)] min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium truncate">
              <Wallet className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span className="sm:hidden truncate">Keluar</span>
              <span className="hidden sm:inline">Keuangan Bulan Ini</span>
            </span>
            <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-1.5 sm:mt-2.5 text-sm sm:text-lg font-semibold font-mono tabular-nums truncate">
            {formatCompactIDR(stats.expenseMonth)}
          </div>
          <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 font-mono tabular-nums truncate">
            +{formatCompactIDR(stats.incomeMonth)}
          </div>
        </Link>

        <Link
          href="/c/jadwal"
          className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 transition-colors hover:border-[var(--border-strong)] min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium truncate">
              <CalendarDays className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
              <span className="sm:hidden truncate">Jadwal</span>
              <span className="hidden sm:inline">Jadwal Hari Ini</span>
            </span>
            <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-1.5 sm:mt-2.5 text-sm sm:text-lg font-semibold tabular-nums truncate">
            {stats.todayClasses.length} Kelas
          </div>
          <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
            {stats.activeDeadlines.length > 0
              ? `${stats.activeDeadlines.length} deadline`
              : "Aman"}
          </div>
        </Link>

        <Link
          href="/c/gym"
          className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 transition-colors hover:border-[var(--border-strong)] min-w-0"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium truncate">
              <Dumbbell className="h-3.5 w-3.5 text-orange-500 shrink-0" />
              <span className="sm:hidden truncate">Gym</span>
              <span className="hidden sm:inline">Gym & Rekor PR</span>
            </span>
            <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-1.5 sm:mt-2.5 text-sm sm:text-lg font-semibold truncate">
            {stats.latestGym?.gym?.split_name || "Kosong"}
          </div>
          <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 truncate max-w-full">
            <Trophy className="h-3 w-3 shrink-0" />
            <span className="truncate">{stats.prCount} PR</span>
          </div>
        </Link>
      </section>

      {/* Quick Category Pills */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Semua Kategori
          </h2>
          <Link
            href="/ask"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
            Tanya Catatin →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {categories.map((cat) => {
            const style = COLOR_STYLES[cat.color] || COLOR_STYLES.slate;
            const count = entryCountByCat.get(cat.id) || 0;
            return (
              <Link
                key={cat.id}
                href={`/c/${cat.slug}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 transition-colors hover:border-[var(--border-strong)]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-lg shrink-0",
                      style.iconBg,
                      style.iconText
                    )}
                  >
                    <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate text-xs font-medium">
                    {cat.name}
                  </span>
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {count}
                </span>
              </Link>
            );
          })}
          <Link
            href="/meal-prep"
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-[var(--bg-surface)] px-3 py-2.5 transition-colors hover:border-emerald-500/50"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg shrink-0 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                <Utensils className="h-3.5 w-3.5" />
              </span>
              <span className="truncate text-xs font-medium">Meal Prep</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              Cece
            </span>
          </Link>
        </div>
      </section>

      {/* Recent Activity Timeline */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Catatan Terbaru
        </h2>
        {loading ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            Memuat catatan...
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-10 text-center text-sm text-[var(--text-muted)]">
            Belum ada catatan. Mulai ketik, rekam suara, atau tempel foto di atas!
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {entries.slice(0, 5).map((entry) => {
              const cat = catMap.get(entry.category_id);
              const style = COLOR_STYLES[cat?.color || "slate"] || COLOR_STYLES.slate;
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-subtle)]/40 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg shrink-0",
                        style.iconBg,
                        style.iconText
                      )}
                    >
                      <CategoryIcon
                        name={cat?.icon || "FileText"}
                        className="h-4 w-4"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {cat?.name} · {formatWIBDate(entry.occurred_at, { withTime: true, short: true })}
                      </div>
                    </div>
                  </div>
                  {entry.finance && (
                    <span
                      className={cn(
                        "shrink-0 text-xs font-semibold font-mono tabular-nums",
                        entry.finance.tx_type === "income"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-[var(--text-secondary)]"
                      )}
                    >
                      {entry.finance.tx_type === "income" ? "+" : "-"}
                      {formatCompactIDR(entry.finance.amount_idr)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selectedEntry && (
        <EntryDetailDrawer
          entry={selectedEntry}
          category={catMap.get(selectedEntry.category_id)}
          onClose={() => setSelectedEntry(null)}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
          Memuat Brain Dump...
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
