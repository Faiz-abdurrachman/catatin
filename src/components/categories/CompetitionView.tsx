"use client";

import {
  ArrowUpDown,
  Award,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Edit3,
  ExternalLink,
  Globe,
  Link2,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { LiteMarkdown } from "@/components/ui/LiteMarkdown";
import { COLOR_STYLES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type {
  CaptureBatch,
  CatatinEntry,
  Category,
  EntryMetadata,
} from "@/lib/types";
import { cn, formatWIBDate, getWIBParts } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";

type CompStatus = "wishlist" | "registered" | "submitted" | "won" | "expired";
type FilterTab = "open" | "registered" | "all" | "expired";

const STATUS_META: Record<
  CompStatus,
  { label: string; pill: string; activeBtn: string }
> = {
  wishlist: {
    label: "Tertarik",
    pill: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    activeBtn: "bg-amber-500 text-white border-amber-500",
  },
  registered: {
    label: "Daftar",
    pill: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
    activeBtn: "bg-sky-600 text-white border-sky-600",
  },
  submitted: {
    label: "Submit",
    pill: "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
    activeBtn: "bg-violet-600 text-white border-violet-600",
  },
  won: {
    label: "Menang",
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    activeBtn: "bg-emerald-600 text-white border-emerald-600",
  },
  expired: {
    label: "Lewat",
    pill: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
    activeBtn: "bg-zinc-600 text-white border-zinc-600",
  },
};

const CYCLE_ORDER: CompStatus[] = ["wishlist", "registered", "submitted", "won"];

function parseDateOnlyUtc(dateStr?: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr.trim())) return null;
  const [y, m, d] = dateStr.trim().slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

function diffDaysWib(targetDateStr: string | undefined, todayKey: string): number | null {
  const targetMs = parseDateOnlyUtc(targetDateStr);
  const todayMs = parseDateOnlyUtc(todayKey);
  if (targetMs === null || todayMs === null) return null;
  return Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

function formatDateOnlyId(dateStr?: string): string {
  if (!dateStr) return "—";
  const clean = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return dateStr;
  const d = new Date(`${clean}T00:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

function getEffectiveStatus(entry: CatatinEntry, todayKey: string): CompStatus {
  const raw = String(entry.metadata?.competition_status || "wishlist") as CompStatus;
  if (raw === "won") return "won";
  if (raw === "expired") return "expired";
  const target =
    (entry.metadata?.deadline as string | undefined) ||
    (entry.metadata?.event_date as string | undefined);
  const diff = diffDaysWib(target, todayKey);
  if (diff !== null && diff < 0 && raw === "wishlist") {
    return "expired";
  }
  return raw in STATUS_META ? raw : "wishlist";
}

type CategoryFilter =
  | "all"
  | "Hackathon"
  | "Web3"
  | "AI & Data"
  | "UI/UX"
  | "Tech & Dev"
  | "Bisnis & Case"
  | "KTI & Essay";
type DeadlineFilter = "all" | "7d" | "30d" | "tba";
type FormatFilter = "all" | "Online" | "Hybrid" | "Offline";
type CostFilter = "all" | "free" | "paid";
type LocationRegion =
  | "online"
  | "indonesia"
  | "yogyakarta"
  | "jabodetabek"
  | "bandung"
  | "jateng_jatim"
  | "luar_negeri";
type LocationFilter = "all" | LocationRegion;
type EligibilityFilter = "all" | "open_only";
type SortOption = "deadline" | "newest" | "title";

const CATEGORY_FILTER_OPTIONS: CategoryFilter[] = [
  "all",
  "Hackathon",
  "Web3",
  "AI & Data",
  "UI/UX",
  "Tech & Dev",
  "Bisnis & Case",
  "KTI & Essay",
];

const LOCATION_FILTER_OPTIONS: { id: LocationFilter; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "online", label: "Online" },
  { id: "indonesia", label: "Indonesia" },
  { id: "yogyakarta", label: "Yogyakarta" },
  { id: "jabodetabek", label: "Jabodetabek" },
  { id: "bandung", label: "Bandung" },
  { id: "jateng_jatim", label: "Jateng & Jatim" },
  { id: "luar_negeri", label: "Luar Negeri" },
];

function getCompetitionLocationInfo(entry: CatatinEntry): {
  label: string;
  regions: LocationRegion[];
} {
  const meta = entry.metadata || {};
  const explicitLocation = String(meta.location || "").trim() || null;
  const format = String(meta.format || "").trim() || null;
  const organizer = String(meta.organizer || "").trim() || null;
  const eligibility = String(meta.eligibility || "").trim() || null;
  const shortFormat = getShortFormatBadge(format || undefined);

  const hay = [
    explicitLocation || "",
    format || "",
    organizer || "",
    entry.title,
    eligibility || "",
    (entry.content_md || "").slice(0, 500),
  ]
    .join(" ")
    .toLowerCase();

  const regions = new Set<LocationRegion>();
  if (shortFormat === "Online") regions.add("online");

  let detectedPlace: string | null = null;
  let isIndonesia = false;

  if (/\byogyakarta\b|\bjogja\b|\bumy\b|\bamikom\b|\bugm\b|\buii\b|\buny\b|\bunu yogyakarta\b|muhammadiyah yogyakarta/.test(hay)) {
    regions.add("yogyakarta");
    regions.add("indonesia");
    isIndonesia = true;
    if (/\bumy\b|muhammadiyah yogyakarta/.test(hay)) detectedPlace = "Yogyakarta (UMY)";
    else if (/\bamikom\b/.test(hay)) detectedPlace = "Yogyakarta (Univ. Amikom)";
    else if (/\bugm\b/.test(hay)) detectedPlace = "Yogyakarta (UGM)";
    else if (/\buii\b/.test(hay)) detectedPlace = "Yogyakarta (UII)";
    else detectedPlace = "Yogyakarta";
  } else if (
    /\bjakarta\b|\bdepok\b|\bbogor\b|\btangerang\b|\bbekasi\b|\bjabodetabek\b|\bfeb ui\b|\bescape ui\b|\bshare ui\b|\bdwdg_ui\b|universitas indonesia|uin syarif hidayatullah|\bipb\b|gunadarma|\baftech\b|studentsxceos/.test(
      hay
    )
  ) {
    regions.add("jabodetabek");
    regions.add("indonesia");
    isIndonesia = true;
    if (/uin syarif hidayatullah/.test(hay)) detectedPlace = "Jakarta (UIN Syarif Hidayatullah)";
    else if (/\baftech\b/.test(hay)) detectedPlace = "Jakarta (AFTECH)";
    else if (/\bipb\b/.test(hay)) detectedPlace = "Bogor (IPB University)";
    else if (/gunadarma/.test(hay)) detectedPlace = "Depok (Univ. Gunadarma)";
    else if (/feb ui|universitas indonesia|escape ui|share ui|dwdg_ui/.test(hay)) {
      detectedPlace = "Depok / Jakarta (UI)";
    } else if (/studentsxceos/.test(hay)) detectedPlace = "Jakarta (StudentsxCEOs)";
    else detectedPlace = "Jabodetabek";
  } else if (/\bbandung\b|\bitb\b|\bderrick\b|\bipfest\b|\bichec\b|himateka itb|telkom university(?! surabaya)|\bunpad\b|\bulbi\b/.test(hay)) {
    regions.add("bandung");
    regions.add("indonesia");
    isIndonesia = true;
    if (/harvard/.test(hay) && /\bitb\b|bandung/.test(hay)) {
      detectedPlace = "Bandung (ITB Hub) & Daring";
    } else if (/\bitb\b|\bderrick\b|\bipfest\b|\bichec\b/.test(hay)) {
      detectedPlace = "Bandung (ITB)";
    } else {
      detectedPlace = "Bandung";
    }
  } else if (
    /\bsemarang\b|\budinus\b|\bdncc\b|\bpolines\b|techcomfest|polytechnic computer club|\bsurabaya\b|\bubaya\b|ifubaya|upn veteran jawa timur|\bunair\b|ciputra|uc online|\bumsura\b|\bmalang\b|prime\.ub|brawijaya|\bits\b|\bsolo\b|\bsurakarta\b|\bundip\b/.test(
      hay
    )
  ) {
    regions.add("jateng_jatim");
    regions.add("indonesia");
    isIndonesia = true;
    if (/\budinus\b|\bdncc\b/.test(hay)) detectedPlace = "Semarang (Udinus)";
    else if (/techcomfest|polytechnic computer club|\bpolines\b/.test(hay)) detectedPlace = "Semarang (Polines)";
    else if (/upn veteran jawa timur/.test(hay)) detectedPlace = "Surabaya (UPN Veteran Jatim)";
    else if (/\bunair\b/.test(hay)) detectedPlace = "Surabaya (Unair)";
    else if (/ciputra|uc online/.test(hay)) detectedPlace = "Surabaya (Univ. Ciputra)";
    else if (/\bubaya\b|ifubaya/.test(hay)) detectedPlace = "Surabaya (UBAYA)";
    else if (/\bumsura\b/.test(hay)) detectedPlace = "Surabaya (UMSURA)";
    else if (/prime\.ub|brawijaya|\bmalang\b/.test(hay)) detectedPlace = "Malang (Univ. Brawijaya)";
    else if (/\bsemarang\b/.test(hay)) detectedPlace = "Semarang";
    else if (/\bsurabaya\b/.test(hay)) detectedPlace = "Surabaya";
    else detectedPlace = "Jawa Tengah & Timur";
  } else if (
    /\bpadang\b|tekinfo pnp|\baceh\b|lldikti wilayah xiii|\briau\b|\bunri\b|caltex riau|\bpalembang\b|bina darma|\bbali\b|unbi|undiksha|pendidikan ganesha|\bmakassar\b|\bmedan\b|\blampung\b|\bserang\b|\bbanten\b/.test(
      hay
    )
  ) {
    regions.add("indonesia");
    isIndonesia = true;
    if (/\bpadang\b|tekinfo pnp/.test(hay)) detectedPlace = "Padang (Telkom AI Center / PNP)";
    else if (/\baceh\b|lldikti wilayah xiii/.test(hay)) detectedPlace = "Aceh";
    else if (/caltex riau/.test(hay)) detectedPlace = "Pekanbaru, Riau (PCR)";
    else if (/\bunri\b|\briau\b/.test(hay)) detectedPlace = "Pekanbaru, Riau (UNRI)";
    else if (/bina darma|\bpalembang\b/.test(hay)) detectedPlace = "Palembang (Univ. Bina Darma)";
    else if (/undiksha|pendidikan ganesha/.test(hay)) detectedPlace = "Bali (Undiksha)";
    else if (/\bunbi\b|\bbali\b/.test(hay)) detectedPlace = "Bali (Univ. Bali Internasional)";
    else if (/\blampung\b/.test(hay)) detectedPlace = "Bandar Lampung";
    else if (/\bserang\b|\bbanten\b/.test(hay)) detectedPlace = "Serang, Banten";
    else detectedPlace = "Indonesia";
  }

  let overseasPlace: string | null = null;
  if (/stanford/.test(hay)) overseasPlace = "Stanford, California, AS";
  else if (/caltech|pasadena/.test(hay)) overseasPlace = "Pasadena, California, AS";
  else if (/santa clara/.test(hay)) overseasPlace = "Santa Clara, California, AS";
  else if (/uiuc|urbana-champaign|hackillinois/.test(hay)) overseasPlace = "Illinois (UIUC), AS";
  else if (/new york|\bnyc\b/.test(hay) && !/online \(global\)/.test(hay)) overseasPlace = "New York City, AS";
  else if (/denver|ethdenver/.test(hay)) overseasPlace = "Denver, Colorado, AS";
  else if (/tokyo|\bjapan\b|jepang/.test(hay)) overseasPlace = "Tokyo, Jepang";
  else if (/lisbon|portugal/.test(hay)) overseasPlace = "Lisbon, Portugal";
  else if (/prague|ethprague|ceko/.test(hay)) overseasPlace = "Prague, Ceko";
  else if (/cannes|\bfrance\b|prancis/.test(hay)) overseasPlace = "Cannes, Prancis";
  else if (/hong kong|\bhku\b/.test(hay)) overseasPlace = "Hong Kong (HKU)";
  else if (/singapore|singapura|\bnaisc\b|token2049|\byai\.sg\b|\bnus\b/.test(hay)) overseasPlace = "Singapura";
  else if (/thammasat|rangsit|thailand/.test(hay)) overseasPlace = "Rangsit, Thailand (SIIT Thammasat)";
  else if (/kochi|tinkerspace/.test(hay)) overseasPlace = "Kochi, India";
  else if (/jaipur|lnmhacks/.test(hay)) overseasPlace = "Jaipur, India (Online CTF)";
  else if (/chennai|ssn hacks|ssn college/.test(hay)) overseasPlace = "Chennai, India (SSN)";
  else if (/surat|gujarat|scetathon/.test(hay)) overseasPlace = "Surat, Gujarat, India";
  else if (/coimbatore/.test(hay)) overseasPlace = "Coimbatore, India";
  else if (/west bank|al-quds/.test(hay)) overseasPlace = "West Bank, Palestina";
  else if (/\begypt\b|mesir/.test(hay)) overseasPlace = "Mesir (Arab Open Univ.)";
  else if (/\balgeria\b|aljazair/.test(hay)) overseasPlace = "Aljazair / Global";
  else if (/são paulo|sao paulo/.test(hay)) overseasPlace = "Global / São Paulo (Online)";
  else if (/\bindia\b|\bnhai\b|ey techathon/.test(hay)) overseasPlace = "India";

  if (overseasPlace) regions.add("luar_negeri");

  if (!isIndonesia && !overseasPlace) {
    const formatLoc = `${explicitLocation || ""} ${format || ""}`.toLowerCase();
    if (/\bglobal\b|\bworldwide\b/.test(formatLoc) && !/\bindonesia\b/.test(formatLoc)) {
      regions.add("luar_negeri");
    } else if (
      /\bindonesia\b|\bnasional\b|\bkomdigi\b|\bhacktiv8\b|\bpusbisnas\b|\badbis\b|\bnacops\b|\bnaffec\b|\bwise\b|wiranegara|jambore statistika|ioe2027|\brp\s*\d/.test(
        hay
      )
    ) {
      regions.add("indonesia");
      isIndonesia = true;
    } else if (
      /\bglobal\b|\bworldwide\b|hackquest|ethglobal|microsoft|l'oreal|loreal|\bqnx\b|\baws\b|atlassian|kaggle|\bzoho\b|\bnova\b|clone hackathon|designboat|courtyard|colosseum|superteam|dorahacks|taikai|devpost|ctftime|mlh/.test(
        hay
      )
    ) {
      regions.add("luar_negeri");
    } else if (/\bmahasiswa\b|\bpelajar\b|\bsiswa sma\b|\bsmk\b/.test(hay)) {
      regions.add("indonesia");
      isIndonesia = true;
    }
  }

  let label = explicitLocation || "";
  if (!label) {
    if (overseasPlace) {
      label =
        shortFormat === "Online" && !overseasPlace.toLowerCase().includes("online")
          ? `Online — ${overseasPlace}`
          : shortFormat === "Hybrid" && !overseasPlace.toLowerCase().includes("daring")
            ? `Hybrid — ${overseasPlace}`
            : overseasPlace;
    } else if (detectedPlace) {
      label =
        shortFormat === "Online"
          ? `Online — ${detectedPlace}`
          : shortFormat === "Hybrid" && !detectedPlace.includes("Daring")
            ? `Hybrid — ${detectedPlace}`
            : detectedPlace;
    } else if (regions.has("indonesia")) {
      label =
        shortFormat === "Online"
          ? "Online (Nasional Indonesia)"
          : shortFormat === "Hybrid"
            ? "Hybrid (Indonesia)"
            : "Indonesia";
    } else if (regions.has("luar_negeri")) {
      label = shortFormat === "Online" ? "Online (Global)" : "Global / Internasional";
    } else {
      label = format || "Online";
    }
  }

  return { label, regions: [...regions] };
}

function getCountdownBadge(
  entry: CatatinEntry,
  todayKey: string
): { label: string; className: string; sortDays: number; diff: number | null } {
  const target =
    (entry.metadata?.deadline as string | undefined) ||
    (entry.metadata?.event_date as string | undefined);
  const diff = diffDaysWib(target, todayKey);

  if (diff === null) {
    return {
      label: "TBD",
      className: "bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]",
      sortDays: 9999,
      diff: null,
    };
  }
  if (diff < 0) {
    return {
      label: "Lewat",
      className: "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400 border-zinc-500/20",
      sortDays: 10000 - diff,
      diff,
    };
  }
  if (diff === 0) {
    return {
      label: "Hari ini!",
      className: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 font-semibold",
      sortDays: 0,
      diff,
    };
  }
  if (diff === 1) {
    return {
      label: "Besok!",
      className: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25 font-semibold",
      sortDays: 1,
      diff,
    };
  }
  if (diff <= 7) {
    return {
      label: `H-${diff}`,
      className: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25 font-semibold",
      sortDays: diff,
      diff,
    };
  }
  return {
    label: `H-${diff}`,
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    sortDays: diff,
    diff,
  };
}

function getShortFormatBadge(format?: string): string | null {
  if (!format) return null;
  const lower = format.toLowerCase();
  if (lower.includes("hybrid")) return "Hybrid";
  if (lower.includes("online") || lower.includes("virtual") || lower.includes("remote")) {
    return "Online";
  }
  if (lower.includes("offline") || lower.includes("on-site") || lower.includes("onsite")) {
    return "Offline";
  }
  return format.slice(0, 12);
}

function getRestrictionTag(eligibility?: string): string | null {
  if (!eligibility) return null;
  const low = eligibility.toLowerCase();
  if (
    low.includes("intra-college") ||
    low.includes("intra-school") ||
    low.includes("khusus mahasiswa prodi") ||
    low.includes("khusus mahasiswa jurusan")
  ) {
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

function getCompetitionCategories(
  entry: CatatinEntry
): Exclude<CategoryFilter, "all">[] {
  const meta = entry.metadata || {};
  const hay = [
    entry.title,
    ...(entry.tags || []),
    String(meta.organizer || ""),
    String(meta.eligibility || ""),
  ]
    .join(" ")
    .toLowerCase();
  const hayFull = [hay, entry.content_md || ""].join(" ").toLowerCase();

  const out: Exclude<CategoryFilter, "all">[] = [];
  if (
    /hackathon|buildathon|hacktech|hackillinois|treehacks|scetathon|lunathon|dinacom|hack-to-win|\bhack\b|game jam|startup sprint/.test(
      hay
    )
  ) {
    out.push("Hackathon");
  }
  if (
    /\bweb3\b|blockchain|\bcrypto\b(?!graphy)|ethglobal|arbitrum|bittensor|\bbnb\b|solidity|onchain|\bdefi\b|stellar|hackquest|\bsolana\b|polkadot|ethdenver|ethprague|token2049|colosseum|superteam|alvey|\bmoi\b/.test(
      hay
    )
  ) {
    out.push("Web3");
  }
  if (
    /\bai\b|agent|agentic|\bllm\b|machine learning|data science|datavers|kaggle|statistika|vibecoding|vibe coding|deeptech|tinyml|quantum|big data|genai|gen ai/.test(
      hay
    )
  ) {
    out.push("AI & Data");
  }
  if (
    /\bui\s*\/\s*ux\b|\bux\s*\/\s*ui\b|\buiux\b|\bui\s+ux\b|user\s*interface|user\s*experience|product\s*design|web\s*design|desain\s*web|design\s*hackathon|\bfigma\b|wireframe|desain\s*antarmuka|desain\s*aplikasi|interaction\s*design|type\s*design|coin\s*design/.test(
      hayFull
    )
  ) {
    out.push("UI/UX");
  }
  if (
    /frontend|backend|fullstack|software|web\s*dev|webdev|web\s*application|mobile\s*app|\biot\b|internet\s*of\s*things|developer|coding|\bctf\b|cyber\s*security|cybersecurity|capture\s*the\s*flag|programming|networking|open source|open-source|swift|gsoc|summer of code|\berp\b|\btech\b/.test(
      hay
    )
  ) {
    out.push("Tech & Dev");
  }
  if (
    /business|\bbmc\b|\bbcc\b|marketing|entrepreneur|case competition|startup|imagine cup|brandstorm|fintech|innobiz|ideaverse|\berp\b|\bnexus\b/.test(
      hay
    )
  ) {
    out.push("Bisnis & Case");
  }
  if (
    /\bessay\b|\besai\b|\bkti\b|\bpaper\b|\bposter\b|\bdebat\b|olimpiade|\blcc\b|smart competition|\babstract\b|submit idea|infografis|karya tulis|karya ilmiah/.test(
      hay
    )
  ) {
    out.push("KTI & Essay");
  }
  return out;
}

function getCostTag(entry: CatatinEntry): "free" | "paid" | null {
  const meta = entry.metadata || {};
  const hay = [
    entry.title,
    entry.content_md || "",
    String(meta.prize || ""),
    String(meta.eligibility || ""),
    String(meta.format || ""),
    String(meta.url || ""),
    ...(entry.tags || []),
  ]
    .join(" ")
    .toLowerCase();

  const explicitlyFree =
    /biaya:\s*gratis|gratis\s*\(free|free to enter|free registration|tanpa biaya|tidak dipungut biaya|biaya pendaftaran gratis/i.test(
      hay
    );
  const isPaid =
    /\bhtm\b|biaya pendaftaran.*rp\s*[1-9]|biaya registrasi.*rp\s*[1-9]|berbayar|rp\.?\s*\d{2,3}\.?\d{3}\s*\/?\s*(tim|orang|peserta|karya)|gelombang.*\brp\s*[1-9]|reguler.*\brp\s*[1-9]|registration fee.*\$\s*[1-9]/i.test(
      hay
    );

  if (isPaid && !explicitlyFree) return "paid";

  const isFree =
    explicitlyFree ||
    /\bgratis\b|\bno fee\b|hackquest\.io|ethglobal|kaggle|imagine cup|hackillinois|hacktech|treehacks|bittensor|arbitrum|bnb privacy/i.test(
      hay
    );
  if (isFree) return "free";

  return null;
}

function parsePublicSubmission(batch: CaptureBatch): {
  url: string;
  title: string;
  submitter: string;
  note: string;
} {
  const lines = String(batch.raw_text || "").split("\n");
  let url = "";
  let title = "";
  let submitter = "";
  let note = "";
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith("Link:")) url = t.slice(5).trim();
    else if (t.startsWith("Nama:")) title = t.slice(5).trim();
    else if (t.startsWith("Pengirim:")) submitter = t.slice(9).trim();
    else if (t.startsWith("Catatan:")) note = t.slice(8).trim();
  }
  if (!url) {
    const m = String(batch.raw_text || "").match(/https?:\/\/\S+/i);
    if (m?.[0]) url = m[0];
  }
  return { url, title, submitter, note };
}

function isSafeExternalUrl(url?: string): url is string {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

interface FormState {
  title: string;
  organizer: string;
  deadline: string;
  event_date: string;
  format: string;
  location: string;
  prize: string;
  eligibility: string;
  url: string;
  register_url: string;
  competition_status: CompStatus;
  content_md: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  organizer: "",
  deadline: "",
  event_date: "",
  format: "Online",
  location: "",
  prize: "",
  eligibility: "",
  url: "",
  register_url: "",
  competition_status: "wishlist",
  content_md: "",
};

export function CompetitionView({
  category,
  entries,
}: {
  category: Category;
  entries: CatatinEntry[];
}) {
  const {
    pendingBatches,
    submitBrainDump,
    setActivePreviewBatch,
    discardBatch,
    createQuickEntry,
    updateEntry,
    deleteEntry,
  } = useCatatin();
  const todayKey = getWIBParts(new Date()).dateKey;

  const [tab, setTab] = useState<FilterTab>("open");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>("all");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [costFilter, setCostFilter] = useState<CostFilter>("all");
  const [locationFilter, setLocationFilter] = useState<LocationFilter>("all");
  const [eligibilityFilter, setEligibilityFilter] =
    useState<EligibilityFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("deadline");
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("entry");
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CatatinEntry | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [signedMap, setSignedMap] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [analyzingBatchId, setAnalyzingBatchId] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const publicSubmissions = useMemo(
    () =>
      pendingBatches.filter((b) =>
        String(b.raw_text || "").startsWith("[USULAN PUBLIK]")
      ),
    [pendingBatches]
  );

  const handleAnalyzePublicSubmission = async (batch: CaptureBatch) => {
    const parsed = parsePublicSubmission(batch);
    const promptParts = [
      "Ini adalah usulan lomba / hackathon untuk kategori lomba.",
      parsed.url ? `Link: ${parsed.url}` : "",
      parsed.title ? `Nama: ${parsed.title}` : "",
      parsed.submitter ? `Pengirim: Usulan Publik (${parsed.submitter})` : "",
      parsed.note ? `Catatan: ${parsed.note}` : "",
    ].filter(Boolean);

    setAnalyzeError(null);
    setAnalyzingBatchId(batch.id);
    try {
      await submitBrainDump({
        rawText: promptParts.join("\n"),
        rawMedia: [],
        source: "web",
      });
      await discardBatch(batch.id);
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : "Gagal menganalisa usulan dengan AI. Coba lagi atau klik Review."
      );
    } finally {
      setAnalyzingBatchId(null);
    }
  };

  const handleCopyPublicLink = async () => {
    const publicUrl = "https://lomba.faizzz.web.id";
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedPublic(true);
      setTimeout(() => setCopiedPublic(false), 2200);
    } catch {
      window.open(publicUrl, "_blank", "noopener,noreferrer");
    }
  };

  const colorStyle = COLOR_STYLES[category.color] || COLOR_STYLES.amber;

  const selectedEntry = useMemo(
    () => (selectedId ? entries.find((e) => e.id === selectedId) || null : null),
    [entries, selectedId]
  );

  // On-demand media signing when opening detail sheet for older entries
  useEffect(() => {
    if (!selectedEntry) return;
    const missing = selectedEntry.media
      .filter((m) => !m.url && m.storage_path && !m.storage_path.startsWith("local/"))
      .map((m) => m.storage_path);
    if (missing.length === 0) return;

    let cancelled = false;
    fetch("/api/media/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: missing }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.urls) {
          setSignedMap((prev) => ({ ...prev, ...data.urls }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [selectedEntry]);

  const stats = useMemo(() => {
    let open = 0;
    let registered = 0;
    let won = 0;
    let expired = 0;
    for (const e of entries) {
      const st = getEffectiveStatus(e, todayKey);
      if (st === "expired") expired++;
      else open++;
      if (st === "registered" || st === "submitted" || st === "won") registered++;
      if (st === "won") won++;
    }
    return { open, registered, won, expired };
  }, [entries, todayKey]);

  const tabScopedEntries = useMemo(
    () =>
      entries.filter((entry) => {
        const st = getEffectiveStatus(entry, todayKey);
        if (tab === "open" && st === "expired") return false;
        if (
          tab === "registered" &&
          st !== "registered" &&
          st !== "submitted" &&
          st !== "won"
        ) {
          return false;
        }
        if (tab === "expired" && st !== "expired") return false;
        return true;
      }),
    [entries, tab, todayKey]
  );

  const categoryCounts = useMemo(() => {
    const map: Record<CategoryFilter, number> = {
      all: tabScopedEntries.length,
      Hackathon: 0,
      Web3: 0,
      "AI & Data": 0,
      "UI/UX": 0,
      "Tech & Dev": 0,
      "Bisnis & Case": 0,
      "KTI & Essay": 0,
    };
    for (const entry of tabScopedEntries) {
      for (const c of getCompetitionCategories(entry)) {
        map[c] = (map[c] || 0) + 1;
      }
    }
    return map;
  }, [tabScopedEntries]);

  const activeAdvancedCount =
    (deadlineFilter !== "all" ? 1 : 0) +
    (formatFilter !== "all" ? 1 : 0) +
    (costFilter !== "all" ? 1 : 0) +
    (locationFilter !== "all" ? 1 : 0) +
    (eligibilityFilter !== "all" ? 1 : 0);

  const hasAnyFilter =
    categoryFilter !== "all" ||
    activeAdvancedCount > 0 ||
    query.trim().length > 0 ||
    sortBy !== "deadline";

  const resetFilters = () => {
    setCategoryFilter("all");
    setDeadlineFilter("all");
    setFormatFilter("all");
    setCostFilter("all");
    setLocationFilter("all");
    setEligibilityFilter("all");
    setSortBy("deadline");
    setQuery("");
  };

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tabScopedEntries
      .filter((entry) => {
        if (
          categoryFilter !== "all" &&
          !getCompetitionCategories(entry).includes(categoryFilter)
        ) {
          return false;
        }

        const cd = getCountdownBadge(entry, todayKey);
        if (deadlineFilter === "7d") {
          if (cd.diff === null || cd.diff < 0 || cd.diff > 7) return false;
        } else if (deadlineFilter === "30d") {
          if (cd.diff === null || cd.diff < 0 || cd.diff > 30) return false;
        } else if (deadlineFilter === "tba") {
          if (cd.diff !== null) return false;
        }

        if (
          formatFilter !== "all" &&
          getShortFormatBadge(entry.metadata?.format as string | undefined) !==
            formatFilter
        ) {
          return false;
        }

        if (costFilter !== "all" && getCostTag(entry) !== costFilter) {
          return false;
        }

        const locInfo = getCompetitionLocationInfo(entry);
        if (
          locationFilter !== "all" &&
          !locInfo.regions.includes(locationFilter)
        ) {
          return false;
        }

        if (
          eligibilityFilter === "open_only" &&
          getRestrictionTag(entry.metadata?.eligibility as string | undefined) !==
            null
        ) {
          return false;
        }

        if (!q) return true;
        const meta = entry.metadata || {};
        const blob = `${entry.title} ${meta.organizer || ""} ${meta.prize || ""} ${meta.format || ""} ${locInfo.label} ${meta.eligibility || ""} ${entry.content_md} ${entry.tags.join(" ")}`.toLowerCase();
        return blob.includes(q);
      })
      .sort((a, b) => {
        const latestTs = (x: CatatinEntry) =>
          Math.max(
            Date.parse(String(x.created_at || "")) || 0,
            Date.parse(String(x.updated_at || "")) || 0,
            Date.parse(String(x.occurred_at || "")) || 0
          );
        if (sortBy === "newest") {
          return latestTs(b) - latestTs(a);
        }
        if (sortBy === "title") {
          return a.title.localeCompare(b.title);
        }
        if (tab === "expired") {
          return latestTs(b) - latestTs(a);
        }
        const ca = getCountdownBadge(a, todayKey).sortDays;
        const cb = getCountdownBadge(b, todayKey).sortDays;
        if (ca !== cb) return ca - cb;
        return latestTs(b) - latestTs(a);
      });
  }, [
    tabScopedEntries,
    categoryFilter,
    deadlineFilter,
    formatFilter,
    costFilter,
    locationFilter,
    eligibilityFilter,
    query,
    sortBy,
    tab,
    todayKey,
  ]);

  const cycleStatus = async (entry: CatatinEntry) => {
    const current = getEffectiveStatus(entry, todayKey);
    const idx = CYCLE_ORDER.indexOf(current);
    const next: CompStatus =
      idx >= 0 ? CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length] : "wishlist";
    await updateEntry(entry.id, {
      metadata: {
        ...entry.metadata,
        competition_status: next,
      },
    });
  };

  const setStatusDirect = async (entry: CatatinEntry, next: CompStatus) => {
    await updateEntry(entry.id, {
      metadata: {
        ...entry.metadata,
        competition_status: next,
      },
    });
  };

  const openAddModal = () => {
    setEditingEntry(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (entry: CatatinEntry) => {
    const meta = entry.metadata || {};
    setEditingEntry(entry);
    setForm({
      title: entry.title,
      organizer: String(meta.organizer || ""),
      deadline: String(meta.deadline || "").slice(0, 10),
      event_date: String(meta.event_date || "").slice(0, 10),
      format: String(meta.format || ""),
      location: String(meta.location || ""),
      prize: String(meta.prize || ""),
      eligibility: String(meta.eligibility || ""),
      url: String(meta.url || ""),
      register_url: String(meta.register_url || ""),
      competition_status: getEffectiveStatus(entry, todayKey),
      content_md: entry.content_md || "",
    });
    setModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const nextMeta: EntryMetadata = {
        ...(editingEntry?.metadata || {}),
        organizer: form.organizer.trim() || undefined,
        deadline: form.deadline.trim() || undefined,
        event_date: form.event_date.trim() || undefined,
        format: form.format.trim() || undefined,
        location: form.location.trim() || undefined,
        prize: form.prize.trim() || undefined,
        eligibility: form.eligibility.trim() || undefined,
        url: form.url.trim() || undefined,
        register_url: form.register_url.trim() || undefined,
        competition_status: form.competition_status,
      };

      if (editingEntry) {
        await updateEntry(editingEntry.id, {
          title: form.title.trim(),
          content_md: form.content_md.trim(),
          metadata: nextMeta,
        });
      } else {
        await createQuickEntry({
          temp_id: `lomba-${Date.now()}`,
          category_slug: category.slug,
          title: form.title.trim(),
          content_md: form.content_md.trim(),
          occurred_at: new Date().toISOString(),
          tags: ["lomba"],
          metadata: nextMeta,
          attach_media_indices: [],
        });
      }
      setModalOpen(false);
      setEditingEntry(null);
      setForm(EMPTY_FORM);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry: CatatinEntry) => {
    if (!confirm(`Hapus lomba "${entry.title}" permanen?`)) return;
    await deleteEntry(entry.id);
    setSelectedId(null);
  };

  const selectedImages = useMemo(
    () =>
      (selectedEntry?.media || [])
        .filter((m) => m.media_type === "image")
        .map((m) => ({
          ...m,
          url: m.url || signedMap[m.storage_path],
        }))
        .filter((m) => Boolean(m.url)),
    [selectedEntry, signedMap]
  );

  const lastUpdatedLabel = useMemo(() => {
    let latest = 0;
    for (const e of entries) {
      for (const raw of [e.updated_at, e.created_at, e.occurred_at]) {
        const ts = Date.parse(String(raw || ""));
        if (Number.isFinite(ts) && ts > latest) latest = ts;
      }
    }
    if (!latest) return null;
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(latest));
  }, [entries]);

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
              Tracker hackathon &amp; lomba
              {lastUpdatedLabel ? ` · Update ${lastUpdatedLabel}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyPublicLink}
            title="Salin link publik https://lomba.faizzz.web.id untuk dibagikan ke teman"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
          >
            {copiedPublic ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400">
                  Tersalin
                </span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5 text-sky-500" />
                <span className="sm:hidden">Share</span>
                <span className="hidden sm:inline">Link Publik</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="sm:hidden">Lomba</span>
            <span className="hidden sm:inline">Tambah Lomba</span>
          </button>
        </div>
      </div>

      {/* Compact 4-Stat Strip */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 sm:p-3 min-w-0">
          <div className="text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
            Buka
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {stats.open}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 sm:p-3 min-w-0">
          <div className="text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
            Daftar
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
            {stats.registered}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 sm:p-3 min-w-0">
          <div className="text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
            Menang
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.won}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 sm:p-3 min-w-0">
          <div className="text-[10px] sm:text-[11px] text-[var(--text-muted)] truncate">
            Lewat
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-[var(--text-muted)]">
            {stats.expired}
          </div>
        </div>
      </div>

      {/* Pending Public Submissions Approval Queue (from lomba.faizzz.web.id) */}
      {publicSubmissions.length > 0 && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/8 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                Usulan Lomba Masuk dari Publik ({publicSubmissions.length})
              </div>
            </div>
            <span className="text-[10px] font-medium text-sky-700 dark:text-sky-300 whitespace-nowrap">
              Menunggu ACC
            </span>
          </div>

          {analyzeError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
              {analyzeError}
            </div>
          )}

          <div className="divide-y divide-sky-500/15 rounded-xl border border-sky-500/20 bg-[var(--bg-surface)] overflow-hidden">
            {publicSubmissions.map((batch) => {
              const info = parsePublicSubmission(batch);
              const busy = analyzingBatchId === batch.id;
              return (
                <div
                  key={batch.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {info.title || info.url || "Usulan Lomba"}
                    </div>
                    {info.url && (
                      <a
                        href={info.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 hover:underline max-w-full truncate"
                      >
                        <span className="truncate">{info.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    )}
                    <div className="text-[10px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-2">
                      {info.submitter && <span>Dari: {info.submitter}</span>}
                      {info.note && <span className="truncate max-w-md">{info.note}</span>}
                      <span>
                        {formatWIBDate(batch.created_at, { withTime: true })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAnalyzePublicSubmission(batch)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-solid-fg)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{busy ? "Membaca..." : "Analisa AI + ACC"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setActivePreviewBatch(batch)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
                    >
                      Review
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => discardBatch(batch.id)}
                      className="rounded-lg border border-rose-500/25 bg-rose-500/8 px-2.5 py-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 cursor-pointer whitespace-nowrap"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Tabs + Search + Filter Toggle + Sort */}
      <div className="space-y-2">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="grid grid-cols-4 sm:inline-flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shrink-0">
            {(
              [
                { id: "open", label: "Buka" },
                { id: "registered", label: "Daftar" },
                { id: "all", label: "Semua" },
                { id: "expired", label: "Lewat" },
              ] as { id: FilterTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer text-center whitespace-nowrap",
                  tab === t.id
                    ? "bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 flex-1 md:justify-end min-w-0">
            <div className="relative flex-1 min-w-[180px] md:max-w-[230px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari lomba, web3..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-7 py-2 sm:py-1.5 text-xs focus:border-[var(--border-strong)] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 sm:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0",
                filterOpen || activeAdvancedCount > 0
                  ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {activeAdvancedCount > 0 && (
                <span className="font-mono text-[10px] rounded-full bg-white/20 px-1.5">
                  {activeAdvancedCount}
                </span>
              )}
            </button>

            <div className="relative shrink-0">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <select
                aria-label="Urutkan lomba"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="appearance-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-7 pr-6 py-2 sm:py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="deadline">Terdekat</option>
                <option value="newest">Terbaru</option>
                <option value="title">A-Z</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--text-muted)]" />
            </div>
          </div>
        </div>

        {/* Horizontal Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {CATEGORY_FILTER_OPTIONS.map((cat) => {
            const active = categoryFilter === cat;
            const count = categoryCounts[cat];
            if (cat !== "all" && count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors",
                  active
                    ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <span>{cat === "all" ? "Semua Bidang" : cat}</span>
                <span className="font-mono text-[10px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Expandable Advanced Filter Panel */}
        {filterOpen && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Waktu Deadline
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: "7d", label: "7 Hari" },
                    { id: "30d", label: "30 Hari" },
                    { id: "tba", label: "TBA" },
                  ] as { id: DeadlineFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDeadlineFilter(opt.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                      deadlineFilter === opt.id
                        ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Format Acara
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: "Online", label: "Online" },
                    { id: "Hybrid", label: "Hybrid" },
                    { id: "Offline", label: "Offline" },
                  ] as { id: FormatFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormatFilter(opt.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                      formatFilter === opt.id
                        ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Biaya Pendaftaran
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: "free", label: "Gratis" },
                    { id: "paid", label: "Berbayar" },
                  ] as { id: CostFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCostFilter(opt.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                      costFilter === opt.id
                        ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Akses Peserta
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setEligibilityFilter("all")}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                    eligibilityFilter === "all"
                      ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                  )}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setEligibilityFilter("open_only")}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                    eligibilityFilter === "open_only"
                      ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                  )}
                >
                  Terbuka
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4 space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <MapPin className="h-3 w-3" />
                <span>Lokasi</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LOCATION_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLocationFilter(opt.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                      locationFilter === opt.id
                        ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Result Count & Reset */}
        {hasAnyFilter && (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--text-muted)]">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {filteredEntries.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {tabScopedEntries.length}
              </strong>{" "}
              lomba
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Filter</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact 1-Table / Clean List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 px-4 text-center space-y-2.5">
          <Trophy className="h-7 w-7 mx-auto text-[var(--text-muted)]" />
          <div className="text-sm font-medium">
            {hasAnyFilter
              ? "Tidak ada lomba yang cocok dengan filter ini"
              : "Belum ada lomba di tab ini"}
          </div>
          {hasAnyFilter ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Semua Filter</span>
            </button>
          ) : (
            <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto">
              Share link poster IG / HackQuest / Devpost ke Catatin atau klik Tambah Lomba.
            </p>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          {filteredEntries.map((entry) => {
            const st = getEffectiveStatus(entry, todayKey);
            const stMeta = STATUS_META[st];
            const countdown = getCountdownBadge(entry, todayKey);
            const organizer = String(entry.metadata?.organizer || "").trim();
            const fmtBadge = getShortFormatBadge(
              entry.metadata?.format as string | undefined
            );
            const costTag = getCostTag(entry);
            const prize = String(entry.metadata?.prize || "").trim();
            const rawUrl = String(entry.metadata?.url || "").trim();
            const rawReg = String(entry.metadata?.register_url || "").trim();
            const primaryLink =
              rawReg.startsWith("http://") || rawReg.startsWith("https://")
                ? rawReg
                : rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
                  ? rawUrl
                  : "";
            const sourceLink =
              rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
                ? rawUrl
                : "";

            return (
              <div
                key={entry.id}
                onClick={() => setSelectedId(entry.id)}
                className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3 hover:bg-[var(--bg-subtle)]/40 cursor-pointer min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                    {entry.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] min-w-0">
                    <span className="truncate">
                      {organizer || formatDateOnlyId((entry.metadata?.deadline as string) || (entry.metadata?.event_date as string)) || "Umum"}
                    </span>
                    {fmtBadge && (
                      <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        {fmtBadge}
                      </span>
                    )}
                    {costTag === "free" && (
                      <span className="shrink-0 rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                        Gratis
                      </span>
                    )}
                    {costTag === "paid" && (
                      <span className="shrink-0 rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        Berbayar
                      </span>
                    )}
                    {prize && (
                      <span className="hidden sm:inline shrink-0 truncate max-w-[140px] text-amber-600 dark:text-amber-400 font-medium">
                        · {prize}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {primaryLink && (
                    <a
                      href={primaryLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(ev) => ev.stopPropagation()}
                      title={
                        primaryLink === rawReg
                          ? "Buka link pendaftaran"
                          : "Buka postingan asli"
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] min-h-[28px] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="hidden sm:inline">
                        {primaryLink === rawReg ? "Daftar" : "Link"}
                      </span>
                    </a>
                  )}
                  {sourceLink && sourceLink !== primaryLink && (
                    <a
                      href={sourceLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(ev) => ev.stopPropagation()}
                      title="Buka postingan asli"
                      className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] min-h-[28px] whitespace-nowrap"
                    >
                      <span>IG</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  )}
                  <span
                    className={cn(
                      "rounded-lg border px-1.5 sm:px-2 py-1 text-[10px] font-mono tabular-nums whitespace-nowrap",
                      countdown.className
                    )}
                  >
                    {countdown.label}
                  </span>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      cycleStatus(entry);
                    }}
                    title="Tap untuk ubah status"
                    className={cn(
                      "rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] font-medium whitespace-nowrap cursor-pointer min-h-[28px]",
                      stMeta.pill
                    )}
                  >
                    {stMeta.label}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Sheet / Drawer */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="h-full w-full max-w-xl bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 sm:px-5 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="h-4 w-4 text-amber-500 shrink-0" />
                <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                  Detail Lomba
                </span>
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 text-[10px] font-mono tabular-nums shrink-0",
                    getCountdownBadge(selectedEntry, todayKey).className
                  )}
                >
                  {getCountdownBadge(selectedEntry, todayKey).label}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedEntry)}
                  title="Edit info lomba"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedEntry)}
                  title="Hapus lomba"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight leading-snug">
                  {selectedEntry.title}
                </h2>
                {selectedEntry.metadata?.organizer && (
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    oleh <strong className="text-[var(--text-primary)]">{String(selectedEntry.metadata.organizer)}</strong>
                  </p>
                )}
              </div>

              {/* Poster Image(s) */}
              {selectedImages.length > 0 && (
                <div className="space-y-2">
                  <div
                    className={cn(
                      "grid gap-2",
                      selectedImages.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    )}
                  >
                    {selectedImages.map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setLightboxUrl(img.url || null)}
                        className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] cursor-pointer"
                      >
                        <img
                          src={img.url}
                          alt={img.file_name || "Poster lomba"}
                          loading="lazy"
                          decoding="async"
                          className="max-h-72 w-full object-contain bg-[var(--bg-canvas)]"
                        />
                        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[10px] font-medium text-white">
                          <ZoomIn className="h-3 w-3" /> Zoom
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Status Selector Pills */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Status Partisipasi
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    ["wishlist", "registered", "submitted", "won", "expired"] as CompStatus[]
                  ).map((st) => {
                    const active = getEffectiveStatus(selectedEntry, todayKey) === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusDirect(selectedEntry, st)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                          active
                            ? STATUS_META[st].activeBtn
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        {STATUS_META[st].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action Buttons: Buka Post Asli & Link Daftar */}
              {(isSafeExternalUrl(selectedEntry.metadata?.url as string | undefined) ||
                isSafeExternalUrl(
                  selectedEntry.metadata?.register_url as string | undefined
                )) && (
                <div className="flex flex-wrap gap-2">
                  {isSafeExternalUrl(
                    selectedEntry.metadata?.register_url as string | undefined
                  ) && (
                    <a
                      href={String(selectedEntry.metadata.register_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] min-w-[130px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Link Daftar
                    </a>
                  )}
                  {isSafeExternalUrl(
                    selectedEntry.metadata?.url as string | undefined
                  ) && (
                    <a
                      href={String(selectedEntry.metadata.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-w-[130px]"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Buka Post Asli
                    </a>
                  )}
                </div>
              )}

              {/* Structured Info Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <Clock className="h-3 w-3" /> Deadline
                  </div>
                  <div className="mt-0.5 text-xs font-semibold truncate">
                    {formatDateOnlyId(selectedEntry.metadata?.deadline as string | undefined)}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <Calendar className="h-3 w-3" /> Tanggal Acara
                  </div>
                  <div className="mt-0.5 text-xs font-semibold truncate">
                    {formatDateOnlyId(
                      selectedEntry.metadata?.event_date as string | undefined
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <Globe className="h-3 w-3" /> Format
                  </div>
                  <div className="mt-0.5 text-xs font-semibold truncate">
                    {String(selectedEntry.metadata?.format || "—")}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <MapPin className="h-3 w-3 text-sky-500" /> Lokasi
                  </div>
                  <div className="mt-0.5 text-xs font-semibold truncate">
                    {getCompetitionLocationInfo(selectedEntry).label}
                  </div>
                </div>
                <div className="col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <Award className="h-3 w-3 text-amber-500" /> Hadiah
                  </div>
                  <div className="mt-0.5 text-xs font-semibold">
                    {String(selectedEntry.metadata?.prize || "—")}
                  </div>
                </div>
                <div className="col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 min-w-0">
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <Users className="h-3 w-3" /> Eligibility / Syarat
                  </div>
                  <div className="mt-0.5 text-xs font-medium">
                    {String(selectedEntry.metadata?.eligibility || "—")}
                  </div>
                </div>
              </div>

              {/* AI Summary */}
              {selectedEntry.ai_summary && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/6 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300 mb-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    Ringkasan AI
                  </div>
                  <p className="leading-relaxed">{selectedEntry.ai_summary}</p>
                </div>
              )}

              {/* Markdown Notes */}
              {selectedEntry.content_md && (
                <div className="catatin-prose border-t border-[var(--border-subtle)] pt-3">
                  <LiteMarkdown content={selectedEntry.content_md} />
                </div>
              )}

              {/* Audit / Sender Log */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[11px] text-[var(--text-muted)] space-y-1">
                <div className="font-semibold text-[var(--text-secondary)]">
                  Log Sumber & Catatan
                </div>
                {(selectedEntry.metadata?.source_platform ||
                  selectedEntry.metadata?.sender) && (
                  <div>
                    Sumber:{" "}
                    <strong className="text-[var(--text-primary)]">
                      {String(selectedEntry.metadata?.source_platform || "web")}
                    </strong>
                    {selectedEntry.metadata?.sender && (
                      <>
                        {" "}
                        · Pengirim/Akun:{" "}
                        <strong className="text-[var(--text-primary)]">
                          {String(selectedEntry.metadata.sender)}
                        </strong>
                      </>
                    )}
                  </div>
                )}
                {selectedEntry.metadata?.shared_at && (
                  <div>
                    Dibagikan pada:{" "}
                    {formatWIBDate(String(selectedEntry.metadata.shared_at), {
                      withTime: true,
                    })}
                  </div>
                )}
                <div>
                  Ditambahkan ·{" "}
                  {formatWIBDate(
                    selectedEntry.created_at || selectedEntry.occurred_at,
                    { withTime: true }
                  )}
                </div>
                {selectedEntry.updated_at &&
                  selectedEntry.created_at &&
                  Math.abs(
                    new Date(selectedEntry.updated_at).getTime() -
                      new Date(selectedEntry.created_at).getTime()
                  ) > 5000 && (
                    <div>
                      Terakhir diubah ·{" "}
                      {formatWIBDate(selectedEntry.updated_at, { withTime: true })}
                    </div>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Poster Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Poster lomba ukuran penuh"
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Quick Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h3 className="text-sm font-semibold">
                {editingEntry ? "Edit Info Lomba" : "Tambah Lomba Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Nama Lomba / Hackathon *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Contoh: ETHGlobal Bangkok / GEMASTIK 2026"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Penyelenggara
                  </label>
                  <input
                    type="text"
                    value={form.organizer}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, organizer: e.target.value }))
                    }
                    placeholder="HMIF ITB / @devpost"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Status
                  </label>
                  <select
                    value={form.competition_status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        competition_status: e.target.value as CompStatus,
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <option value="wishlist">Tertarik</option>
                    <option value="registered">Daftar</option>
                    <option value="submitted">Submit</option>
                    <option value="won">Menang</option>
                    <option value="expired">Lewat</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Deadline Daftar
                  </label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, deadline: e.target.value }))
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Tanggal Acara
                  </label>
                  <input
                    type="date"
                    value={form.event_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, event_date: e.target.value }))
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Format
                  </label>
                  <input
                    type="text"
                    value={form.format}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, format: e.target.value }))
                    }
                    placeholder="Online / Hybrid / Offline"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, location: e.target.value }))
                    }
                    placeholder="Yogyakarta / Jakarta / Online (Global)"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Hadiah
                </label>
                <input
                  type="text"
                  value={form.prize}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, prize: e.target.value }))
                  }
                  placeholder="Total Rp 25jt / $10k"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Eligibility / Syarat
                </label>
                <input
                  type="text"
                  value={form.eligibility}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, eligibility: e.target.value }))
                  }
                  placeholder="Mahasiswa Umum · Tim 2-3 orang"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Link Post Asli
                  </label>
                  <input
                    type="url"
                    value={form.url}
                    onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                    placeholder="https://instagram.com/p/..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Link Daftar
                  </label>
                  <input
                    type="url"
                    value={form.register_url}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, register_url: e.target.value }))
                    }
                    placeholder="https://devpost.com/..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Catatan / Timeline / Rules
                </label>
                <textarea
                  rows={3}
                  value={form.content_md}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, content_md: e.target.value }))
                  }
                  placeholder="Ringkasan track, ide tim, catatan penting..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] px-5 py-3 flex justify-end gap-2 safe-pb">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || !form.title.trim()}
                className="rounded-xl bg-[var(--accent-solid)] px-5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-40 cursor-pointer"
              >
                {saving ? "Menyimpan..." : editingEntry ? "Simpan Perubahan" : "Simpan Lomba"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
