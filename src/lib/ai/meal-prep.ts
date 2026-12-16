import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type {
  MealPrepParseResult,
  MealPrepVoiceDraftHoliday,
  MealPrepVoiceDraftSlot,
  MealStatus,
  MealTime,
} from "../meal-prep/types";
import { DAY_NAMES_ID } from "../constants";
import { getWIBParts } from "../utils";
import {
  generateContentResilient,
  normalizeGeminiMimeType,
} from "./gemini-helper";

const ParsedSlotSchema = z.object({
  meal_date: z.string().optional(),
  meal_time: z.enum(["Pagi", "Siang", "Malam", "Snack"]).default("Siang"),
  menu: z.string().min(1),
  protein: z.string().default(""),
  carbs: z.string().default(""),
  fiber: z.string().default(""),
  status: z.enum(["Belum", "Dimasak", "Terkirim"]).default("Belum"),
  notes: z.string().default(""),
});

const ParsedHolidaySchema = z.object({
  holiday_date: z.string(),
  reason: z.string().default("Libur masak"),
});

const MealPrepParseSchema = z.object({
  transcript: z.string().default(""),
  slots: z.array(ParsedSlotSchema).default([]),
  holidays: z.array(ParsedHolidaySchema).default([]),
});

function formatDateKeyOffset(base: Date, deltaDays: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + deltaDays);
  return getWIBParts(d).dateKey;
}

function normalizeDateStr(input: string | undefined, fallbackDate: string): string {
  if (!input) return fallbackDate;
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getWIBParts(parsed).dateKey;
  }
  return fallbackDate;
}

/**
 * Gemini 2.5 Flash Voice & Text Parser specifically tailored for Meal Prep catering input.
 * Understands natural Indonesian speech from Cece Marlika or Faiz (menus, optional protein/carbs/fiber,
 * dates, Pagi/Siang/Malam, status Belum/Dimasak/Terkirim, and Hari Libur Masak).
 */
export async function parseMealPrepVoiceOrText(params: {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
}): Promise<MealPrepParseResult> {
  const rawText = (params.text || "").trim();
  const hasAudio = Boolean(params.audioBase64 && params.audioMimeType);
  const now = new Date();
  const wib = getWIBParts(now);
  const todayKey = wib.dateKey;
  const tomorrowKey = formatDateKeyOffset(now, 1);

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === "your-gemini-api-key") {
    return runLocalFallbackMealPrepParser(rawText, todayKey, tomorrowKey, hasAudio);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    const systemPrompt = `Kamu adalah asisten pencatat Meal Prep catering (Cece Marlika untuk Paiz) berbahasa Indonesia.
Hari & tanggal saat ini (WIB Asia/Jakarta): ${DAY_NAMES_ID[wib.dayOfWeek]}, ${todayKey} (jam ${wib.hour}:${wib.minute}).
Besok adalah: ${tomorrowKey}.

TUGASMU:
1. Dengarkan audio suara (jika ada) dan/atau baca teks yang diberikan. Tuliskan transkrip lengkap dan akurat di field "transcript".
2. Ekstrak jadwal menu makanan ke array "slots":
   - ATURAN KERAS PEMISAHAN SLOT:
     * Dalam 1 kotak meal prep biasanya ada beberapa komponen sekaligus (karbo + lauk/protein + sayur/serat), contoh: "bihun rawon, singkong ayam", "tempe bakar sambal, talas rebus, lalapan", "dada ayam panggang, tumis selada air", "nasi merah ayam woku brokoli".
     * SEMUA komponen untuk tanggal & waktu makan yang sama WAJIB digabung menjadi **1 (SATU) slot utuh**! JANGAN PERNAH dipecah jadi 2 slot terpisah!
     * HANYA pecah menjadi 2+ slot jika pembicara secara eksplisit menyebut **waktu makan berbeda** (misal: "siang ayam panggang, malam sup ayam jahe") ATAU **tanggal/hari berbeda** (misal: "tanggal 17 ..., tanggal 18 ..." atau "besok ..., lusa ...").
   - "meal_date": format WAJIB "YYYY-MM-DD". Hitung tanggal akurat untuk "hari ini" (${todayKey}), "besok" (${tomorrowKey}), "lusa", nama hari (Senin..Minggu terdekat), atau tanggal eksplisit (misal "17 Desember" -> "${wib.year}-12-17").
   - "meal_time": pilih tepat satu dari "Pagi", "Siang", "Malam", "Snack" (default "Siang" jika tidak disebut).
   - "menu": ringkasan nama menu lengkap 1 kotak yang rapi dengan kapital wajar (misal "Bihun rawon, singkong ayam" atau "Dada ayam panggang, tumis selada air").
   - Ekstrak komponen gizi OPSIONAL ke 3 field ini (kosongkan "" jika tidak disebut/tidak relevan, TIDAK perlu mengarang):
     * "protein": komponen protein/lauk (misal "Dada ayam panggang", "Rawon daging, ayam", "Tempe bakar", "Telur rebus")
     * "carbs": komponen karbohidrat (misal "Nasi merah", "Bihun, singkong", "Talas rebus", "Kentang")
     * "fiber": komponen serat/sayur/buah (misal "Brokoli kukus", "Tumis selada air", "Lalapan")
   - "status": pilih tepat satu dari "Belum", "Dimasak", "Terkirim" (default "Belum"; "udah dimasak"/"lagi dimasak" -> "Dimasak"; "udah dikirim"/"terkirim"/"diantar" -> "Terkirim").
   - "notes": catatan tambahan opsional di luar komponen gizi (kosongkan "" jika tidak ada).
3. Jika pembicara menyebut **libur masak / off / nggak masak / skip masak / ada acara** pada tanggal tertentu, masukkan ke array "holidays":
   - "holiday_date": format WAJIB "YYYY-MM-DD"
   - "reason": alasan singkat (misal "Libur masak — acara luar").

KEMBALIKAN HANYA JSON VALID:
{
  "transcript": "string",
  "slots": [
    {
      "meal_date": "YYYY-MM-DD",
      "meal_time": "Pagi|Siang|Malam|Snack",
      "menu": "string",
      "protein": "string",
      "carbs": "string",
      "fiber": "string",
      "status": "Belum|Dimasak|Terkirim",
      "notes": ""
    }
  ],
  "holidays": [
    {
      "holiday_date": "YYYY-MM-DD",
      "reason": "string"
    }
  ]
}`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (rawText) {
      parts.push({ text: `INPUT TEKS:\n"""\n${rawText}\n"""` });
    } else {
      parts.push({
        text: "Dengarkan rekaman suara meal prep di bawah ini, transkripsikan, dan ekstrak daftar menu makanan (gabungkan komponen 1 kotak makan jadi 1 slot beserta protein/carbs/fiber opsional) atau hari libur masak ke JSON.",
      });
    }

    if (hasAudio && params.audioBase64 && params.audioMimeType) {
      parts.push({
        inlineData: {
          mimeType: normalizeGeminiMimeType(params.audioMimeType),
          data: params.audioBase64,
        },
      });
    }

    const response = await generateContentResilient(
      ai,
      {
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          temperature: 0.15,
        },
      },
      modelName
    );

    const parsedJson = JSON.parse(response.text?.trim() || "{}");
    const validated = MealPrepParseSchema.safeParse(parsedJson);

    if (!validated.success) {
      return runLocalFallbackMealPrepParser(rawText, todayKey, tomorrowKey, hasAudio);
    }

    const slots: MealPrepVoiceDraftSlot[] = validated.data.slots.map((s, idx) => ({
      temp_id: `mp-slot-${Date.now()}-${idx}`,
      meal_date: normalizeDateStr(s.meal_date, todayKey),
      meal_time: s.meal_time,
      menu: s.menu.trim(),
      protein: s.protein.trim(),
      carbs: s.carbs.trim(),
      fiber: s.fiber.trim(),
      status: s.status,
      notes: s.notes || "",
    }));

    const holidays: MealPrepVoiceDraftHoliday[] = validated.data.holidays.map(
      (h, idx) => ({
        temp_id: `mp-hol-${Date.now()}-${idx}`,
        holiday_date: normalizeDateStr(h.holiday_date, todayKey),
        reason: h.reason.trim() || "Libur masak",
      })
    );

    return {
      transcript: validated.data.transcript || rawText,
      slots,
      holidays,
      engine: "gemini",
    };
  } catch (err) {
    console.error("[MealPrep Voice Parse Error]", err);
    return {
      ...runLocalFallbackMealPrepParser(rawText, todayKey, tomorrowKey, hasAudio),
      warning: "AI sedang sibuk — hasil sementara dibuat oleh parser lokal.",
    };
  }
}

function runLocalFallbackMealPrepParser(
  rawText: string,
  todayKey: string,
  tomorrowKey: string,
  hasAudio: boolean
): MealPrepParseResult {
  if (!rawText && hasAudio) {
    return {
      transcript: "(Rekaman suara diterima — pasang GEMINI_API_KEY untuk transkrip otomatis)",
      slots: [
        {
          temp_id: `mp-slot-${Date.now()}-0`,
          meal_date: todayKey,
          meal_time: "Siang",
          menu: "Menu dari rekaman suara (edit manual)",
          status: "Belum",
          notes: "",
        },
      ],
      holidays: [],
      engine: "local-fallback",
      warning: "GEMINI_API_KEY belum terpasang — silakan isi teks menu secara manual.",
    };
  }

  const lower = rawText.toLowerCase();
  const targetDate = /\bbesok\b/.test(lower) ? tomorrowKey : todayKey;

  if (/\b(libur|off|tidak\s*masak|nggak\s*masak|ga\s*masak|skip)\b/.test(lower)) {
    return {
      transcript: rawText,
      slots: [],
      holidays: [
        {
          temp_id: `mp-hol-${Date.now()}-0`,
          holiday_date: targetDate,
          reason: rawText,
        },
      ],
      engine: "local-fallback",
    };
  }

  const status: MealStatus = /\b(terkirim|dikirim|diantar)\b/.test(lower)
    ? "Terkirim"
    : /\b(dimasak|masak)\b/.test(lower)
      ? "Dimasak"
      : "Belum";

  // Split by Pagi / Siang / Malam if multiple mentioned
  const segments = rawText
    .split(/(?:,\s*(?=(?:pagi|siang|malam|snack)\b)|\r?\n+|;\s*)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const slots: MealPrepVoiceDraftSlot[] = (segments.length > 0 ? segments : [rawText]).map(
    (seg, idx) => {
      const segLow = seg.toLowerCase();
      let mealTime: MealTime = "Siang";
      if (/\bpagi\b|\bsarapan\b/.test(segLow)) mealTime = "Pagi";
      else if (/\bmalam\b/.test(segLow)) mealTime = "Malam";
      else if (/\bsnack\b|\bcemilan\b/.test(segLow)) mealTime = "Snack";

      const cleanMenu = seg
        .replace(
          /\b(hari\s*ini|besok|lusa|pagi|siang|malam|snack|status|belum|dimasak|terkirim|tanggal\s*\d+\s*\w*)\b/gi,
          ""
        )
        .replace(/^[\s,:\-]+|[\s,:\-]+$/g, "")
        .trim();

      return {
        temp_id: `mp-slot-${Date.now()}-${idx}`,
        meal_date: targetDate,
        meal_time: mealTime,
        menu: cleanMenu
          ? cleanMenu.charAt(0).toUpperCase() + cleanMenu.slice(1)
          : seg,
        status,
        notes: "",
      };
    }
  );

  return {
    transcript: rawText,
    slots,
    holidays: [],
    engine: "local-fallback",
  };
}
