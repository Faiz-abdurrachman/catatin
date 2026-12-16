"use client";

import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { COLOR_STYLES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { cn, formatWIBDate } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

export function CustomTemplateView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const router = useRouter();
  const { createQuickEntry, updateEntry, deleteCategory } = useCatatin();
  const [selectedEntry, setSelectedEntry] = useState<CatatinEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Quick Add fields adapting to template_type
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [numVal, setNumVal] = useState("");
  const [unit, setUnit] = useState("unit");
  const [itemUrl, setItemUrl] = useState("");
  const [colStatus, setColStatus] = useState<"wishlist" | "in_progress" | "done">(
    "wishlist"
  );
  const [rating, setRating] = useState(4);

  const colorStyle = COLOR_STYLES[category.color] || COLOR_STYLES.teal;

  const trackerStats = useMemo(() => {
    if (category.template_type !== "tracker") return null;
    const nums = entries
      .map((e) => Number(e.metadata?.numeric_value))
      .filter((n) => !Number.isNaN(n) && Number.isFinite(n));
    const total = nums.reduce((s, n) => s + n, 0);
    const avg = nums.length > 0 ? total / nums.length : 0;
    const latest = nums[0] ?? 0;
    const sampleUnit =
      String(entries[0]?.metadata?.unit || "").trim() || "unit";
    return { total, avg, latest, count: nums.length, unit: sampleUnit };
  }, [category.template_type, entries]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const metadata: Record<string, unknown> = {};
    if (category.template_type === "checklist") {
      metadata.is_completed = false;
      metadata.priority = priority;
    } else if (category.template_type === "tracker") {
      metadata.numeric_value = Number(numVal || 0);
      metadata.unit = unit.trim() || "unit";
    } else if (category.template_type === "collection") {
      metadata.url = itemUrl.trim();
      metadata.collection_status = colStatus;
      metadata.rating = rating;
    }

    await createQuickEntry({
      temp_id: `cus-${Date.now()}`,
      category_slug: category.slug,
      title: title.trim(),
      content_md: content.trim(),
      occurred_at: new Date().toISOString(),
      tags: [category.slug],
      metadata,
      attach_media_indices: [],
    });

    setTitle("");
    setContent("");
    setNumVal("");
    setItemUrl("");
    setAddOpen(false);
  };

  const handleDeleteCategory = async () => {
    if (
      !confirm(
        `Hapus kategori custom "${category.name}" beserta semua catatannya?`
      )
    ) {
      return;
    }
    await deleteCategory(category.id);
    router.push("/");
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl shrink-0",
              colorStyle.iconBg,
              colorStyle.iconText
            )}
          >
            <CategoryIcon name={category.icon} className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {category.name}
              </h1>
              <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-mono uppercase text-[var(--text-muted)]">
                {category.template_type}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-xl">
              {category.ai_description || "Kategori custom — otomatis dikenali AI saat Brain Dump."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah</span>
          </button>
          {!category.is_system && (
            <button
              type="button"
              onClick={handleDeleteCategory}
              title="Hapus kategori"
              className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-muted)] hover:border-rose-500/40 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* TRACKER KPI SUMMARY */}
      {category.template_type === "tracker" && trackerStats && (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">
              Terakhir
            </div>
            <div className="mt-1 text-sm sm:text-lg font-bold font-mono tabular-nums truncate">
              {new Intl.NumberFormat("id-ID").format(trackerStats.latest)}{" "}
              <span className="text-[10px] sm:text-xs font-normal text-[var(--text-muted)]">
                {trackerStats.unit}
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">
              Total
            </div>
            <div className="mt-1 text-sm sm:text-lg font-bold font-mono tabular-nums truncate">
              {new Intl.NumberFormat("id-ID").format(trackerStats.total)}{" "}
              <span className="text-[10px] sm:text-xs font-normal text-[var(--text-muted)]">
                {trackerStats.unit}
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">
              Rata-rata
            </div>
            <div className="mt-1 text-sm sm:text-lg font-bold font-mono tabular-nums truncate">
              {trackerStats.avg.toFixed(1)}{" "}
              <span className="text-[10px] sm:text-xs font-normal text-[var(--text-muted)]">
                {trackerStats.unit}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* EMPTY STATE */}
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
          Belum ada item di {category.name}. Tambah manual atau langsung lempar ke Brain Dump!
        </div>
      ) : category.template_type === "checklist" ? (
        /* CHECKLIST VIEW */
        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          {entries.map((entry) => {
            const done = Boolean(entry.metadata?.is_completed);
            const prio = String(entry.metadata?.priority || "medium");
            return (
              <div
                key={entry.id}
                className="flex items-start gap-3 px-4 py-3.5 hover:bg-[var(--bg-subtle)]/40"
              >
                <button
                  type="button"
                  onClick={() =>
                    updateEntry(entry.id, {
                      metadata: { ...entry.metadata, is_completed: !done },
                    })
                  }
                  className="mt-0.5 text-[var(--text-muted)] hover:text-emerald-500 cursor-pointer"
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
                  {entry.content_md && (
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                      {entry.content_md}
                    </p>
                  )}
                </div>
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase",
                    prio === "high"
                      ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      : prio === "low"
                        ? "bg-zinc-500/10 text-zinc-500"
                        : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  )}
                >
                  {prio}
                </span>
              </div>
            );
          })}
        </div>
      ) : category.template_type === "collection" ? (
        /* COLLECTION CARDS VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {entries.map((entry) => {
            const url = String(entry.metadata?.url || "");
            const status = String(entry.metadata?.collection_status || "wishlist");
            const r = Number(entry.metadata?.rating || 0);
            return (
              <div
                key={entry.id}
                onClick={() => setSelectedEntry(entry)}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between hover:border-[var(--border-strong)] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      {status.replace("_", " ")}
                    </span>
                    {r > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-xs text-amber-500 font-mono">
                        <Star className="h-3 w-3 fill-current" /> {r}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold">{entry.title}</h3>
                  {entry.content_md && (
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)] line-clamp-3">
                      {entry.content_md}
                    </p>
                  )}
                </div>
                {url && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(ev) => ev.stopPropagation()}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline truncate"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{url}</span>
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* TRACKER & NOTES LIST VIEW */
        <div className="space-y-2.5">
          {entries.map((entry) => (
            <div
              key={entry.id}
              onClick={() => setSelectedEntry(entry)}
              className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">{entry.title}</div>
                {entry.content_md && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                    {entry.content_md}
                  </p>
                )}
                <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                  {formatWIBDate(entry.occurred_at, { withTime: true })}
                </div>
              </div>
              {category.template_type === "tracker" &&
                entry.metadata?.numeric_value !== undefined && (
                  <div className="shrink-0 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-right">
                    <div className="text-sm font-bold font-mono tabular-nums">
                      {new Intl.NumberFormat("id-ID").format(
                        Number(entry.metadata.numeric_value)
                      )}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {String(entry.metadata.unit || "")}
                    </div>
                  </div>
                )}
            </div>
          ))}
        </div>
      )}

      {/* Quick Add Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleAdd}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Tambah ke {category.name}</h3>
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
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul item"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
            {category.template_type === "checklist" && (
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as "low" | "medium" | "high")
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                <option value="high">Prioritas Tinggi</option>
                <option value="medium">Prioritas Sedang</option>
                <option value="low">Prioritas Rendah</option>
              </select>
            )}
            {category.template_type === "tracker" && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="any"
                  required
                  value={numVal}
                  onChange={(e) => setNumVal(e.target.value)}
                  placeholder="Angka (misal: 18500)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Satuan (km, kg, jam)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                />
              </div>
            )}
            {category.template_type === "collection" && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={itemUrl}
                  onChange={(e) => setItemUrl(e.target.value)}
                  placeholder="URL / Link (opsional)"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={colStatus}
                    onChange={(e) =>
                      setColStatus(
                        e.target.value as "wishlist" | "in_progress" | "done"
                      )
                    }
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <option value="wishlist">Wishlist</option>
                    <option value="in_progress">Sedang</option>
                    <option value="done">Selesai</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    placeholder="Rating 1-5"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            )}
            <textarea
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Catatan tambahan (opsional)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan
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
