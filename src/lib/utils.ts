import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatIDR(amount: number): string {
  const abs = Math.abs(Math.round(amount || 0));
  const formatted = new Intl.NumberFormat("id-ID").format(abs);
  return amount < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatCompactIDR(amount: number): string {
  const abs = Math.abs(amount || 0);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp ${abs}`;
}

export function getWIBNow(): Date {
  return new Date();
}

export function getWIBParts(dateInput: Date | string = new Date()) {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: parts.hour,
    minute: parts.minute,
    dayOfWeek: weekdayMap[parts.weekday] ?? date.getDay(),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function formatWIBDate(
  dateInput: Date | string,
  options?: { withTime?: boolean; short?: boolean }
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "-";
  const dateStr = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: options?.short ? undefined : "short",
    day: "numeric",
    month: options?.short ? "short" : "long",
    year: options?.short ? undefined : "numeric",
  }).format(date);

  if (!options?.withTime) return dateStr;

  const timeStr = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${dateStr}, ${timeStr} WIB`;
}

export function formatWIBTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function toLocalDateTimeInputValue(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const p = getWIBParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}T${p.hour}:${p.minute}`;
}

export function normalizeExerciseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bdb\b/g, "dumbbell")
    .replace(/\bbb\b/g, "barbell")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (!weightKg || weightKg <= 0) return 0;
  if (reps <= 1) return Number(weightKg.toFixed(1));
  // Epley formula
  return Number((weightKg * (1 + reps / 30)).toFixed(1));
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48);
}

/**
 * Local-only detector (runs 100% in browser before anything touches AI)
 * Warns user if they accidentally paste passwords, PINs, or API tokens into general Brain Dump.
 */
export function detectLocalSecretPatterns(text: string): {
  hasSecret: boolean;
  reasons: string[];
} {
  if (!text || text.trim().length < 4) {
    return { hasSecret: false, reasons: [] };
  }
  const reasons: string[] = [];
  if (/(?:password|passwd|pw|pass|katasandi|kata\s*sandi)\s*[:=\-]\s*\S+/i.test(text)) {
    reasons.push("Terdeteksi format password (contoh: pass: / password:)");
  }
  if (/\b(?:pin\s*(?:atm|bca|mandiri|bri|bni|gopay|ovo|hp)?)\s*[:=\-]?\s*\d{4,8}\b/i.test(text)) {
    reasons.push("Terdeteksi pola nomor PIN");
  }
  if (/\b(?:sk-[a-zA-Z0-9_-]{16,}|ghp_[a-zA-Z0-9]{20,}|AIzaSy[a-zA-Z0-9_-]{20,})\b/.test(text)) {
    reasons.push("Terdeteksi API Key / Secret Token");
  }
  if (/\b(?:otp|cvv|seed\s*phrase|recovery\s*code)\b/i.test(text) && /\d{3,}/.test(text)) {
    reasons.push("Terdeteksi kode rahasia / recovery");
  }
  return { hasSecret: reasons.length > 0, reasons };
}
