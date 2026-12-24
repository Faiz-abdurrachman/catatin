"use client";

import {
  Code2,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { COLOR_STYLES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CatatinEntry, Category } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";
import { EntryDetailDrawer } from "./EntryDetailDrawer";

type SkillStatus = "wishlist" | "in_progress" | "done";
type StatusFilter = "all" | SkillStatus;

const DEFAULT_TOPICS = [
  "Vibe Coding",
  "AI Tools",
  "Web3",
  "Dev",
  "Design",
  "Knowledge",
] as const;

const TOPIC_COLORS: Record<string, string> = {
  "Vibe Coding": "bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25",
  "AI Tools": "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
  Web3: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
  Dev: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
  Design: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
  Knowledge: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
};

const SKILL_STATUS_META: Record<SkillStatus, { label: string; pill: string }> = {
  wishlist: {
    label: "Mau Pelajari",
    pill: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
  },
  in_progress: {
    label: "Dipraktek",
    pill: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
  },
  done: {
    label: "Paham",
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  },
};

const STATUS_CYCLE: SkillStatus[] = ["wishlist", "in_progress", "done"];

function getSkillStatus(entry: CatatinEntry): SkillStatus {
  const raw = String(entry.metadata?.collection_status || "wishlist");
  if (raw === "in_progress" || raw === "done") return raw;
  return "wishlist";
}

function getSkillTopic(entry: CatatinEntry): string {
  const raw = String(entry.metadata?.topic || "").trim();
  return raw || "Knowledge";
}

function stripMarkdownPreview(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafeExternalUrl(url?: string): url is string {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

export function SkillsView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const { createQuickEntry, updateEntry } = useCatatin();
  const [selectedTopic, setSelectedTopic] = useState<string>("Semua");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("entry");
  });
  const [addOpen, setAddOpen] = useState(false);

  // Quick Add state
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("Vibe Coding");
  const [customTopic, setCustomTopic] = useState("");
  const [url, setUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [status, setStatus] = useState<SkillStatus>("wishlist");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const colorStyle = COLOR_STYLES[category.color] || COLOR_STYLES.teal;

  const selectedEntry = useMemo(
    () => (selectedId ? entries.find((e) => e.id === selectedId) || null : null),
    [entries, selectedId]
  );

  // Dynamically combine default topics + any custom topic present in entries
  const topicList = useMemo(() => {
    const base = new Set<string>(DEFAULT_TOPICS);
    for (const e of entries) {
      const t = String(e.metadata?.topic || "").trim();
      if (t) base.add(t);
    }
    return ["Semua", ...Array.from(base)];
  }, [entries]);

  const statusCounts = useMemo(() => {
    let wishlist = 0;
    let in_progress = 0;
    let done = 0;
    for (const e of entries) {
      const st = getSkillStatus(e);
      if (st === "wishlist") wishlist++;
      else if (st === "in_progress") in_progress++;
      else done++;
    }
    return { all: entries.length, wishlist, in_progress, done };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedTopic !== "Semua" && getSkillTopic(entry) !== selectedTopic) {
        return false;
      }
      if (statusFilter !== "all" && getSkillStatus(entry) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const meta = entry.metadata || {};
      const blob = `${entry.title} ${entry.content_md} ${entry.ai_summary || ""} ${meta.topic || ""} ${meta.sender || ""} ${meta.source_platform || ""} ${meta.url || ""} ${entry.tags.join(" ")}`.toLowerCase();
      return blob.includes(q);
    });
  }, [entries, query, selectedTopic, statusFilter]);

  const cycleStatus = async (entry: CatatinEntry) => {
    const current = getSkillStatus(entry);
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
    await updateEntry(entry.id, {
      metadata: {
        ...entry.metadata,
        collection_status: next,
      },
    });
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const resolvedTopic =
        topic === "__custom__" && customTopic.trim()
          ? customTopic.trim()
          : topic === "__custom__"
            ? "Knowledge"
            : topic;
      const cleanUrl = url.trim();
      let sourcePlatform: string | undefined;
      if (cleanUrl) {
        const lower = cleanUrl.toLowerCase();
        if (lower.includes("instagram.com")) sourcePlatform = "instagram";
        else if (lower.includes("youtube.com") || lower.includes("youtu.be"))
          sourcePlatform = "youtube";
        else if (lower.includes("github.com")) sourcePlatform = "github";
        else if (lower.includes("tiktok.com")) sourcePlatform = "tiktok";
        else if (lower.includes("x.com") || lower.includes("twitter.com"))
          sourcePlatform = "x";
        else sourcePlatform = "web";
      }

      await createQuickEntry({
        temp_id: `skill-${Date.now()}`,
        category_slug: category.slug,
        title: title.trim(),
        content_md: notes.trim(),
        occurred_at: new Date().toISOString(),
        tags: ["skills", resolvedTopic.toLowerCase().replace(/\s+/g, "-")],
        metadata: {
          topic: resolvedTopic,
          url: cleanUrl || undefined,
          source_platform: sourcePlatform,
          sender: author.trim() || undefined,
          collection_status: status,
        },
        attach_media_indices: [],
      });

      setTitle("");
      setUrl("");
      setAuthor("");
      setNotes("");
      setCustomTopic("");
      setStatus("wishlist");
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={cn(
              "mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl shrink-0",
              colorStyle.iconBg,
              colorStyle.iconText
            )}
          >
            <CategoryIcon name={category.icon} className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight truncate">
              {category.name}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {entries.length} resource · {statusCounts.done} paham · {statusCounts.in_progress} dipraktek
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] shrink-0 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="sm:hidden">Skill</span>
          <span className="hidden sm:inline">Tambah Skill</span>
        </button>
      </div>

      {/* Topic Filter Pills (Horizontal swipe on 360px, wrap on desktop) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
        {topicList.map((t) => {
          const active = selectedTopic === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTopic(t)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              )}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* Status Filter Toggle + Inline Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="grid grid-cols-4 sm:inline-flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {(
            [
              { id: "all", label: "Semua" },
              { id: "wishlist", label: "Pelajari" },
              { id: "in_progress", label: "Praktek" },
              { id: "done", label: "Paham" },
            ] as { id: StatusFilter; label: string }[]
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={cn(
                "rounded-lg px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer text-center whitespace-nowrap",
                statusFilter === st.id
                  ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari tips, tools, repo..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 py-1.5 text-xs focus:border-[var(--border-strong)] focus:outline-none"
          />
        </div>
      </div>

      {/* Clean Compact Resource List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 px-4 text-center space-y-2">
          <Code2 className="h-7 w-7 mx-auto text-[var(--text-muted)]" />
          <div className="text-sm font-medium">Belum ada catatan skill di filter ini</div>
          <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto">
            Share reel Vibe Coding, video YouTube, atau repo GitHub ke Catatin untuk dirangkum otomatis.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry) => {
            const topicLabel = getSkillTopic(entry);
            const topicBadge =
              TOPIC_COLORS[topicLabel] ||
              "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20";
            const st = getSkillStatus(entry);
            const stMeta = SKILL_STATUS_META[st];
            const linkUrl = String(entry.metadata?.url || "").trim();
            const sourceLabel = [
              entry.metadata?.sender ? String(entry.metadata.sender) : "",
              entry.metadata?.source_platform
                ? String(entry.metadata.source_platform)
                : "",
            ]
              .filter(Boolean)
              .join(" · ");
            const previewText =
              entry.ai_summary || stripMarkdownPreview(entry.content_md || "");
            const hasImage = entry.media.some((m) => m.media_type === "image");

            return (
              <div
                key={entry.id}
                onClick={() => setSelectedId(entry.id)}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 hover:border-[var(--border-strong)] cursor-pointer space-y-2 min-w-0"
              >
                {/* Top Meta Row */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        "shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                        topicBadge
                      )}
                    >
                      {topicLabel}
                    </span>
                    {sourceLabel && (
                      <span className="truncate text-[11px] text-[var(--text-muted)]">
                        {sourceLabel}
                      </span>
                    )}
                    {hasImage && (
                      <ImageIcon className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSafeExternalUrl(linkUrl) && (
                      <a
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(ev) => ev.stopPropagation()}
                        title="Buka link sumber"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        cycleStatus(entry);
                      }}
                      title="Tap untuk ubah progres belajar"
                      className={cn(
                        "rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] font-medium whitespace-nowrap cursor-pointer min-h-[28px]",
                        stMeta.pill
                      )}
                    >
                      {stMeta.label}
                    </button>
                  </div>
                </div>

                {/* Title & 2-Line Takeaway Preview */}
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold leading-snug text-[var(--text-primary)] line-clamp-2">
                    {entry.title}
                  </h3>
                  {previewText && (
                    <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                      {previewText}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Add Skill Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleAdd}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 safe-pb"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Tambah Skill / Resource</h3>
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
              placeholder="Judul tips / tool / repo"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm focus:border-[var(--border-strong)] focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                {DEFAULT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value="__custom__">Topik lainnya...</option>
              </select>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SkillStatus)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                <option value="wishlist">Mau Pelajari</option>
                <option value="in_progress">Dipraktek</option>
                <option value="done">Paham</option>
              </select>
            </div>

            {topic === "__custom__" && (
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Nama topik custom (misal: Security, Rust)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Link sumber (IG/YT/GitHub)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author / @handle (opsional)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
            </div>

            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="- Poin penting / takeaway yang bisa langsung dipraktekkan"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
            />

            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-40 cursor-pointer"
            >
              {saving ? "Menyimpan..." : "Simpan Skill"}
            </button>
          </form>
        </div>
      )}

      {/* Detail Drawer (with poster, markdown takeaways, URL, audit log & edit/delete) */}
      <EntryDetailDrawer
        entry={selectedEntry}
        category={category}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
