"use client";

import {
  Calendar,
  Check,
  ChevronDown,
  ExternalLink,
  Globe,
  Link2,
  Search,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { LiteMarkdown } from "@/components/ui/LiteMarkdown";

export interface PublicCompetitionItem {
  id: string;
  title: string;
  organizer: string | null;
  deadline: string | null;
  event_date: string | null;
  format: string | null;
  prize: string | null;
  eligibility: string | null;
  url: string | null;
  register_url: string | null;
  competition_status: string;
  content_md: string;
  updated_at: string;
}

type FilterTab = "open" | "all" | "expired";

function parseDateOnlyUtc(dateStr?: string | null): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr.trim())) return null;
  const [y, m, d] = dateStr.trim().slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

function getTodayWibKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function diffDaysWib(
  targetDateStr: string | null | undefined,
  todayKey: string
): number | null {
  const targetMs = parseDateOnlyUtc(targetDateStr);
  const todayMs = parseDateOnlyUtc(todayKey);
  if (targetMs === null || todayMs === null) return null;
  return Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

function formatDateId(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const clean = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return dateStr;
  const dt = new Date(`${clean}T00:00:00+07:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

function getSourceLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("instagram.com")) return "Instagram";
    if (host.includes("devpost.com")) return "Devpost";
    if (host.includes("dorahacks.io")) return "DoraHacks";
    if (host.includes("ethglobal.com")) return "ETHGlobal";
    if (host.includes("kaggle.com")) return "Kaggle";
    return "Link Asli";
  } catch {
    return "Link Asli";
  }
}

function getShortFormat(format?: string | null): string | null {
  if (!format) return null;
  const low = format.toLowerCase();
  if (low.includes("hybrid")) return "Hybrid";
  if (low.includes("online") || low.includes("virtual") || low.includes("remote")) {
    return "Online";
  }
  if (low.includes("offline") || low.includes("on-site") || low.includes("onsite")) {
    return "Offline";
  }
  return format.slice(0, 18);
}

function getRestrictionTag(eligibility?: string | null): string | null {
  if (!eligibility) return null;
  const low = eligibility.toLowerCase();
  if (low.includes("intra-college") || low.includes("intra-school")) {
    return "Khusus Internal";
  }
  if (low.includes("khusus mahasiswa prodi") || low.includes("khusus mahasiswa jurusan")) {
    return "Khusus Internal";
  }
  if (
    (low.includes("siswa sma") || low.includes("secondary school")) &&
    !low.includes("mahasiswa") &&
    !low.includes("university")
  ) {
    return "Khusus SMA";
  }
  if (low.includes("in india") || low.includes("west bank")) {
    return "Terbatas Negara";
  }
  return null;
}

function isCompetitionExpired(
  item: PublicCompetitionItem,
  todayKey: string
): boolean {
  if (item.competition_status === "expired") return true;
  const target = item.deadline || item.event_date;
  const diff = diffDaysWib(target, todayKey);
  return diff !== null && diff < 0;
}

function getCountdownInfo(
  item: PublicCompetitionItem,
  todayKey: string
): { label: string; tone: string; sortDays: number } {
  const target = item.deadline || item.event_date;
  const diff = diffDaysWib(target, todayKey);

  if (diff === null) {
    return {
      label: "TBA",
      tone: "bg-slate-100/90 text-slate-600 border-slate-200/80",
      sortDays: 9999,
    };
  }
  if (diff < 0) {
    return {
      label: "Lewat",
      tone: "bg-slate-100/80 text-slate-500 border-slate-200/70",
      sortDays: 10000 + Math.abs(diff),
    };
  }
  if (diff === 0) {
    return {
      label: "Hari ini",
      tone: "bg-rose-50 text-rose-700 border-rose-200",
      sortDays: 0,
    };
  }
  if (diff === 1) {
    return {
      label: "Besok",
      tone: "bg-rose-50 text-rose-700 border-rose-200",
      sortDays: 1,
    };
  }
  if (diff <= 7) {
    return {
      label: `H-${diff}`,
      tone: "bg-amber-50 text-amber-800 border-amber-200",
      sortDays: diff,
    };
  }
  return {
    label: `H-${diff}`,
    tone: "bg-sky-50 text-sky-700 border-sky-200",
    sortDays: diff,
  };
}

function GlacialBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none bg-[#F2F7FC]"
    >
      {/* Layer 1: Architectural sky wash */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 90% at 12% 8%, rgba(224, 242, 254, 0.92) 0%, rgba(242, 247, 252, 0.45) 55%, rgba(219, 234, 254, 0.65) 100%)",
        }}
      />

      {/* Layer 2: Drifting caustic orb A */}
      <div
        className="glacial-caustic-a absolute -top-[18%] -left-[10%] w-[64vw] h-[64vw] max-w-[780px] max-h-[780px] rounded-full opacity-75"
        style={{
          background:
            "radial-gradient(circle at 42% 42%, rgba(186, 230, 253, 0.92) 0%, rgba(125, 211, 252, 0.34) 44%, rgba(186, 230, 253, 0) 74%)",
          filter: "blur(56px)",
        }}
      />

      {/* Layer 3: Drifting caustic orb B */}
      <div
        className="glacial-caustic-b absolute -bottom-[20%] -right-[10%] w-[68vw] h-[68vw] max-w-[860px] max-h-[860px] rounded-full opacity-80"
        style={{
          background:
            "radial-gradient(circle at 55% 50%, rgba(219, 234, 254, 0.95) 0%, rgba(186, 230, 253, 0.48) 42%, rgba(224, 242, 254, 0) 72%)",
          filter: "blur(64px)",
        }}
      />

      {/* Layer 4: Drifting caustic orb C */}
      <div
        className="glacial-caustic-c absolute top-[28%] left-[38%] w-[44vw] h-[36vw] max-w-[600px] max-h-[480px] rounded-full opacity-50"
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(14, 165, 233, 0.2) 0%, rgba(224, 242, 254, 0.52) 48%, rgba(255, 255, 255, 0) 78%)",
          filter: "blur(52px)",
        }}
      />

      {/* Layer 5: Architectural 36px dot grid */}
      <div
        className="absolute inset-0 opacity-[0.34]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(2, 132, 199, 0.14) 1px, transparent 0)",
          backgroundSize: "36px 36px",
        }}
      />

      {/* Layer 6: Subtle inline SVG film grain */}
      <svg
        className="absolute inset-0 w-full h-full opacity-[0.026] mix-blend-multiply"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="glacial-lomba-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.78"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#glacial-lomba-grain)" />
      </svg>
    </div>
  );
}

export function PublicLombaBoard({
  items,
  lastUpdatedLabel,
}: {
  items: PublicCompetitionItem[];
  lastUpdatedLabel: string;
}) {
  const [tab, setTab] = useState<FilterTab>("open");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const todayKey = useMemo(() => getTodayWibKey(), []);

  const { openCount, expiredCount } = useMemo(() => {
    let open = 0;
    let expired = 0;
    for (const item of items) {
      if (isCompetitionExpired(item, todayKey)) expired++;
      else open++;
    }
    return { openCount: open, expiredCount: expired };
  }, [items, todayKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => {
        const exp = isCompetitionExpired(item, todayKey);
        if (tab === "open" && exp) return false;
        if (tab === "expired" && !exp) return false;
        if (!q) return true;
        const hay = [
          item.title,
          item.organizer || "",
          item.format || "",
          item.prize || "",
          item.eligibility || "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const ca = getCountdownInfo(a, todayKey).sortDays;
        const cb = getCountdownInfo(b, todayKey).sortDays;
        if (ca !== cb) return ca - cb;
        return a.title.localeCompare(b.title);
      });
  }, [items, tab, query, todayKey]);

  const handleCopyShareLink = async () => {
    try {
      const shareUrl = window.location.href;
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  };

  return (
    <div className="glacial-lomba-page relative isolate">
      <GlacialBackdrop />

      <div className="mx-auto w-full max-w-[960px] px-4 sm:px-6 py-6 sm:py-10 space-y-5">
        {/* Clean Glacial Glass Header */}
        <header className="glacial-glass-elevated rounded-3xl p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0284C7]">
                <Trophy className="h-3.5 w-3.5" strokeWidth={1.7} />
                <span>Daftar Lomba Publik</span>
              </div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#0F172A] leading-tight">
                Daftar Lomba & Hackathon
              </h1>
              <p className="text-sm text-[#475569] leading-relaxed max-w-xl">
                Kumpulan lomba dan hackathon pilihan beserta link pendaftaran dan postingan aslinya.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="glacial-pill inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap shrink-0 self-start"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                  <span className="text-[#059669]">Link Tersalin</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 text-[#0284C7]" strokeWidth={1.75} />
                  <span>Salin Link</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-4 pt-3.5 border-t border-sky-900/[0.08] flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#059669]" />
              <strong className="glacial-mono font-semibold text-[#0F172A]">
                {openCount}
              </strong>{" "}
              masih buka
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-300" />
              <strong className="glacial-mono font-semibold text-[#0F172A]">
                {expiredCount}
              </strong>{" "}
              arsip lewat
            </span>
            <span className="text-[#64748B] sm:ml-auto">
              Update {lastUpdatedLabel}
            </span>
          </div>
        </header>

        {/* Minimal Filter & Search Row */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="glacial-glass inline-grid grid-cols-3 sm:inline-flex gap-1 rounded-2xl p-1">
            {(
              [
                { id: "open", label: `Buka (${openCount})` },
                { id: "all", label: `Semua (${items.length})` },
                { id: "expired", label: `Lewat (${expiredCount})` },
              ] as { id: FilterTab; label: string }[]
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={
                    active
                      ? "glacial-pill-azure rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      : "rounded-xl px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap transition-colors"
                  }
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama lomba atau penyelenggara..."
              className="glacial-glass w-full rounded-2xl pl-9 pr-8 py-2 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-sky-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </section>

        {/* Clean Single Glass List */}
        <main className="glacial-glass rounded-3xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <Trophy
                className="h-7 w-7 mx-auto text-[#64748B]"
                strokeWidth={1.5}
              />
              <p className="text-sm font-medium text-[#0F172A]">
                Tidak ada lomba yang cocok
              </p>
              <p className="text-xs text-[#64748B]">
                Coba ganti tab atau hapus kata kunci pencarian.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-sky-950/[0.07]">
              {filtered.map((item, idx) => {
                const countdown = getCountdownInfo(item, todayKey);
                const shortFmt = getShortFormat(item.format);
                const restriction = getRestrictionTag(item.eligibility);
                const dlText = formatDateId(item.deadline);
                const evText = formatDateId(item.event_date);
                const hasUrl = isSafeHttpUrl(item.url);
                const hasReg =
                  isSafeHttpUrl(item.register_url) &&
                  item.register_url !== item.url;
                const expanded = expandedId === item.id;

                return (
                  <li key={item.id} className="transition-colors hover:bg-white/45">
                    <div
                      onClick={() => setExpandedId(expanded ? null : item.id)}
                      className="px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                    >
                      {/* Left: Title + Quiet Metadata */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start gap-2.5">
                          <span className="glacial-mono mt-0.5 text-[11px] font-medium text-[#64748B] w-5 shrink-0">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <div className="min-w-0 flex-1">
                            <h2 className="text-[14px] sm:text-[15px] font-semibold text-[#0F172A] leading-snug">
                              {item.title}
                            </h2>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569]">
                              {item.organizer && (
                                <span className="truncate max-w-[260px]">
                                  {item.organizer}
                                </span>
                              )}
                              {dlText ? (
                                <span className="glacial-mono text-[#0F172A] font-medium whitespace-nowrap">
                                  DL {dlText}
                                </span>
                              ) : evText ? (
                                <span className="glacial-mono text-[#0F172A] font-medium whitespace-nowrap">
                                  Acara {evText}
                                </span>
                              ) : null}
                              {shortFmt && (
                                <span className="rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-medium text-[#0284C7]">
                                  {shortFmt}
                                </span>
                              )}
                              {restriction && (
                                <span className="rounded-md bg-rose-500/10 px-1.5 py-0.5 text-[11px] font-medium text-[#E11D48]">
                                  {restriction}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right: Countdown + Direct Clickable Original Links */}
                      <div className="flex items-center justify-between sm:justify-end gap-2 pl-7 sm:pl-0 shrink-0">
                        <span
                          className={`glacial-mono rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${countdown.tone}`}
                        >
                          {countdown.label}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {hasReg && (
                            <a
                              href={item.register_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="glacial-pill-azure inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                            >
                              <span>Daftar</span>
                              <ExternalLink className="h-3 w-3" strokeWidth={1.8} />
                            </a>
                          )}

                          {hasUrl && (
                            <a
                              href={item.url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="glacial-pill inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#0F172A] whitespace-nowrap"
                            >
                              <span>{getSourceLabel(item.url!)}</span>
                              <ExternalLink
                                className="h-3 w-3 text-[#0284C7]"
                                strokeWidth={1.8}
                              />
                            </a>
                          )}

                          <button
                            type="button"
                            aria-label={expanded ? "Tutup detail" : "Lihat detail"}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedId(expanded ? null : item.id);
                            }}
                            className="rounded-full p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-white/70 transition-colors cursor-pointer"
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform duration-200 ${
                                expanded ? "rotate-180" : ""
                              }`}
                              strokeWidth={1.75}
                            />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Clean Inline Expandable Detail */}
                    {expanded && (
                      <div className="px-4 sm:px-6 pb-4 pt-1 pl-11 sm:pl-[52px] space-y-3 bg-white/40 border-t border-sky-950/[0.05]">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#475569]">
                          {item.format && (
                            <div className="flex items-start gap-2">
                              <Globe
                                className="h-3.5 w-3.5 text-[#0284C7] mt-0.5 shrink-0"
                                strokeWidth={1.6}
                              />
                              <span>
                                <strong className="text-[#0F172A]">Format:</strong>{" "}
                                {item.format}
                              </span>
                            </div>
                          )}
                          {(dlText || evText) && (
                            <div className="flex items-start gap-2">
                              <Calendar
                                className="h-3.5 w-3.5 text-[#0284C7] mt-0.5 shrink-0"
                                strokeWidth={1.6}
                              />
                              <span>
                                {dlText && (
                                  <>
                                    <strong className="text-[#0F172A]">Deadline:</strong>{" "}
                                    {dlText}
                                  </>
                                )}
                                {dlText && evText ? " | " : ""}
                                {evText && (
                                  <>
                                    <strong className="text-[#0F172A]">Acara:</strong>{" "}
                                    {evText}
                                  </>
                                )}
                              </span>
                            </div>
                          )}
                          {item.eligibility && (
                            <div className="flex items-start gap-2 sm:col-span-2">
                              <Users
                                className="h-3.5 w-3.5 text-[#0284C7] mt-0.5 shrink-0"
                                strokeWidth={1.6}
                              />
                              <span>
                                <strong className="text-[#0F172A]">Syarat:</strong>{" "}
                                {item.eligibility}
                              </span>
                            </div>
                          )}
                          {item.prize && (
                            <div className="flex items-start gap-2 sm:col-span-2">
                              <Trophy
                                className="h-3.5 w-3.5 text-[#0284C7] mt-0.5 shrink-0"
                                strokeWidth={1.6}
                              />
                              <span>
                                <strong className="text-[#0F172A]">Hadiah:</strong>{" "}
                                {item.prize}
                              </span>
                            </div>
                          )}
                        </div>

                        {item.content_md && (
                          <div className="rounded-2xl bg-white/75 border border-white/90 px-3.5 py-2.5 text-xs text-[#334155] leading-relaxed">
                            <LiteMarkdown content={item.content_md} />
                          </div>
                        )}

                        {(hasUrl || hasReg) && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#0284C7] break-all">
                            {hasReg && (
                              <a
                                href={item.register_url!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                              >
                                Link Daftar: {item.register_url}
                              </a>
                            )}
                            {hasUrl && (
                              <a
                                href={item.url!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                              >
                                Sumber: {item.url}
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </main>

        {/* Quiet Read-Only Footer */}
        <footer className="text-center text-xs text-[#64748B] pb-6">
          Halaman baca saja. Daftar ini diperbarui otomatis dari kurasi lomba Faiz.
        </footer>
      </div>
    </div>
  );
}
