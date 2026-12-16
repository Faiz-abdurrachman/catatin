"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Plus,
  Trash2,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FINANCE_SUBCATEGORIES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { cn, formatIDR, getWIBParts } from "@/lib/utils";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function FinanceView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { wallets, addWallet, deleteWallet, createQuickEntry, deleteEntry } =
    useCatatin();
  const nowWib = getWIBParts(new Date());
  const [year, setYear] = useState(nowWib.year);
  const [month, setMonth] = useState(nowWib.month); // 1-12
  const [typeFilter, setTypeFilter] = useState<"all" | "expense" | "income">("all");
  const [walletFilter, setWalletFilter] = useState<string>("all");
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);

  // Manual quick add modal state
  const [addOpen, setAddOpen] = useState(false);
  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [walletName, setWalletName] = useState(wallets[0]?.name || "QRIS / GoPay");
  const [subCategory, setSubCategory] = useState<string>("Makan & Minum");

  // Manage wallet inline
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [newWalletName, setNewWalletName] = useState("");
  const [newWalletType, setNewWalletType] = useState<
    "cash" | "bank" | "ewallet" | "other"
  >("ewallet");

  const monthEntries = useMemo(() => {
    return entries.filter((e) => {
      const p = getWIBParts(e.occurred_at);
      return p.year === year && p.month === month;
    });
  }, [entries, year, month]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    const byWallet = new Map<string, { income: number; expense: number }>();

    for (const e of monthEntries) {
      if (!e.finance) continue;
      const amt = e.finance.amount_idr || 0;
      const wName = e.finance.wallet_name || "Cash";
      const cur = byWallet.get(wName) || { income: 0, expense: 0 };
      if (e.finance.tx_type === "income") {
        income += amt;
        cur.income += amt;
      } else {
        expense += amt;
        cur.expense += amt;
      }
      byWallet.set(wName, cur);
    }

    return { income, expense, net: income - expense, byWallet };
  }, [monthEntries]);

  const filtered = useMemo(() => {
    return monthEntries.filter((e) => {
      if (typeFilter !== "all" && e.finance?.tx_type !== typeFilter) return false;
      if (walletFilter !== "all" && e.finance?.wallet_name !== walletFilter)
        return false;
      return true;
    });
  }, [monthEntries, typeFilter, walletFilter]);

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount.replace(/[^0-9]/g, ""));
    if (!title.trim() || numeric <= 0) return;

    await createQuickEntry({
      temp_id: `fin-${Date.now()}`,
      category_slug: category.slug,
      title: title.trim(),
      content_md: `${title.trim()} (${walletName})`,
      occurred_at: new Date().toISOString(),
      tags: [subCategory.toLowerCase().split(" ")[0]],
      metadata: {},
      finance: {
        tx_type: txType,
        amount_idr: numeric,
        wallet_name: walletName,
        sub_category: subCategory,
        merchant: title.trim(),
      },
      attach_media_indices: [],
    });
    setTitle("");
    setAmount("");
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header & Month Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Keuangan</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Ringkasan pemasukan, pengeluaran, dan dompet / metode bayar.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-xs font-semibold min-w-[116px] text-center">
              {MONTHS_ID[month - 1]} {year}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Transaksi</span>
          </button>
        </div>
      </div>

      {/* 3 KPI Summary Cards (2+1 compact on mobile, 3-col on desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Pengeluaran</span>
            <ArrowUpRight className="h-4 w-4 text-rose-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-base sm:text-xl font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400 truncate">
            {formatIDR(totals.expense)}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Pemasukan</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-base sm:text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatIDR(totals.income)}
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4 flex sm:block items-center justify-between">
          <div className="flex items-center gap-1.5 sm:justify-between text-xs text-[var(--text-secondary)]">
            <span>Arus Kas Bersih</span>
            <WalletIcon className="h-4 w-4 text-[var(--text-muted)]" />
          </div>
          <div
            className={cn(
              "sm:mt-2 text-base sm:text-xl font-semibold font-mono tabular-nums",
              totals.net >= 0
                ? "text-[var(--text-primary)]"
                : "text-rose-600 dark:text-rose-400"
            )}
          >
            {totals.net > 0 ? `+${formatIDR(totals.net)}` : formatIDR(totals.net)}
          </div>
        </div>
      </div>

      {/* Wallet Breakdown Pills (Swipeable single row on mobile) */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Dompet & Metode Bayar
          </span>
          <button
            type="button"
            onClick={() => setWalletModalOpen((v) => !v)}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
          >
            {walletModalOpen ? "Tutup" : "+ Kelola"}
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
          <button
            type="button"
            onClick={() => setWalletFilter("all")}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              walletFilter === "all"
                ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
            )}
          >
            Semua ({monthEntries.length})
          </button>
          {wallets.map((w) => {
            const stat = totals.byWallet.get(w.name);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() =>
                  setWalletFilter((prev) => (prev === w.name ? "all" : w.name))
                }
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5",
                  walletFilter === w.name
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                )}
              >
                <span>{w.name}</span>
                {stat && stat.expense > 0 && (
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    -{formatIDR(stat.expense)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Inline Wallet Manager */}
        {walletModalOpen && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newWalletName}
                onChange={(e) => setNewWalletName(e.target.value)}
                placeholder="Nama dompet baru (misal: Mandiri, SeaBank)"
                className="flex-1 min-w-[180px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
              />
              <select
                value={newWalletType}
                onChange={(e) =>
                  setNewWalletType(e.target.value as "cash" | "bank" | "ewallet" | "other")
                }
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="ewallet">E-Wallet</option>
                <option value="bank">Bank</option>
                <option value="cash">Cash</option>
                <option value="other">Lainnya</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!newWalletName.trim()) return;
                  await addWallet(newWalletName.trim(), newWalletType);
                  setNewWalletName("");
                }}
                className="rounded-xl bg-[var(--accent-solid)] px-3 py-1.5 text-xs font-medium text-[var(--accent-solid-fg)] cursor-pointer"
              >
                Tambah
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {wallets.map((w) => (
                <span
                  key={w.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px]"
                >
                  {w.name}
                  {wallets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteWallet(w.id)}
                      className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Type Filter & List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
            {(["all", "expense", "income"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={cn(
                  "rounded-lg px-3 py-1 font-medium transition-colors cursor-pointer",
                  typeFilter === t
                    ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                )}
              >
                {t === "all" ? "Semua" : t === "expense" ? "Pengeluaran" : "Pemasukan"}
              </button>
            ))}
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {filtered.length} transaksi
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
            Belum ada transaksi di bulan ini. Lempar teks atau foto struk lewat Brain Dump!
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {filtered.map((entry) => {
              const f = entry.finance;
              const isIncome = f?.tx_type === "income";
              const wib = getWIBParts(entry.occurred_at);
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-subtle)]/40 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {entry.title}
                      </span>
                      {entry.media.length > 0 && (
                        <ImageIcon className="h-3.5 w-3.5 text-sky-500 shrink-0" />
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                        {f?.sub_category || "Lainnya"}
                      </span>
                      <span>·</span>
                      <span>{f?.wallet_name || "Cash"}</span>
                      <span>·</span>
                      <span className="font-mono">
                        {wib.day}/{wib.month} {wib.hour}:{wib.minute}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={cn(
                        "text-sm font-semibold font-mono tabular-nums",
                        isIncome
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-[var(--text-primary)]"
                      )}
                    >
                      {isIncome ? "+" : "-"}
                      {formatIDR(f?.amount_idr || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (confirm("Hapus transaksi ini?")) deleteEntry(entry.id);
                      }}
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Manual Add Modal */}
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
              <h3 className="text-sm font-semibold">Catat Transaksi Cepat</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTxType("expense")}
                className={cn(
                  "rounded-xl border py-2 text-xs font-semibold cursor-pointer",
                  txType === "expense"
                    ? "border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                )}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => setTxType("income")}
                className={cn(
                  "rounded-xl border py-2 text-xs font-semibold cursor-pointer",
                  txType === "income"
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                )}
              >
                Pemasukan
              </button>
            </div>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Keterangan / Merchant (misal: Kopi Kenangan)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
            <input
              type="number"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Nominal Rupiah (contoh: 28000)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.name}>
                    {w.name}
                  </option>
                ))}
              </select>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                {FINANCE_SUBCATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Transaksi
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
