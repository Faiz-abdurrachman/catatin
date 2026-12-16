import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { DAY_NAMES_ID } from "../constants";
import type {
  MealPrepAiOperation,
  MealPrepHoliday,
  MealPrepParseResult,
  MealPrepSlot,
  MealPrepVoiceDraftHoliday,
  MealPrepVoiceDraftSlot,
  MealStatus,
  MealTime,
} from "../meal-prep/types";
import { getWIBParts } from "../utils";
import {
  generateContentResilient,
  normalizeGeminiMimeType,
} from "./gemini-helper";

const ParsedSlotSchema = z.object({
  meal_date: z.string().nullish(),
  meal_time: z.enum(["Pagi", "Siang", "Malam", "Snack"]).nullish(),
  menu: z.string().min(1),
  protein: z.string().nullish(),
  carbs: z.string().nullish(),
  fiber: z.string().nullish(),
  status: z.enum(["Belum", "Dimasak", "Terkirim"]).nullish(),
  notes: z.string().nullish(),
});

const ParsedHolidaySchema = z.object({
  holiday_date: z.string(),
  reason: z.string().nullish(),
});

const ParsedOpSchema = z.object({
  op: z.enum(["delete_slot", "update_slot", "merge_slots", "delete_holiday"]),
  slot_id: z.string().nullish(),
  slot_number: z.coerce.number().int().nullish(),
  slot_ids: z.array(z.string()).nullish(),
  slot_numbers: z.array(z.coerce.number().int()).nullish(),
  holiday_id: z.string().nullish(),
  label: z.string().nullish(),
  reason: z.string().nullish(),
  meal_date: z.string().nullish(),
  meal_time: z.enum(["Pagi", "Siang", "Malam", "Snack"]).nullish(),
  menu: z.string().nullish(),
  protein: z.string().nullish(),
  carbs: z.string().nullish(),
  fiber: z.string().nullish(),
  status: z.enum(["Belum", "Dimasak", "Terkirim"]).nullish(),
  notes: z.string().nullish(),
});

const MealPrepParseSchema = z.object({
  transcript: z.string().nullish(),
  summary: z.string().nullish(),
  slots: z.array(ParsedSlotSchema).nullish(),
  holidays: z.array(ParsedHolidaySchema).nullish(),
  operations: z.array(ParsedOpSchema).nullish(),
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

function formatSlotContext(slots: MealPrepSlot[]): string {
  if (slots.length === 0) return "(Belum ada menu di batch aktif)";
  return slots
    .map(
      (s) =>
        `- [id:${s.id}] #${s.slot_number} | tgl:${s.meal_date || "-"} | ${s.meal_time} | status:${s.status} | menu:${s.menu}`
    )
    .join("\n");
}

function formatHolidayContext(holidays: MealPrepHoliday[]): string {
  if (holidays.length === 0) return "(Belum ada hari libur)";
  return holidays
    .map((h) => `- [id:${h.id}] tgl:${h.holiday_date} | alasan:${h.reason}`)
    .join("\n");
}

/**
 * Gemini 2.5 Flash Voice & Text AI Assistant for Meal Prep.
 * Supports BOTH adding new menus/holidays AND batch multi-action management
 * (delete multiple slots, merge split slots into 1, batch status/menu updates, delete holidays).
 */
export async function parseMealPrepVoiceOrText(params: {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  existingSlots?: MealPrepSlot[];
  existingHolidays?: MealPrepHoliday[];
}): Promise<MealPrepParseResult> {
  const rawText = (params.text || "").trim();
  const hasAudio = Boolean(params.audioBase64 && params.audioMimeType);
  const existingSlots = params.existingSlots || [];
  const existingHolidays = params.existingHolidays || [];

  const now = new Date();
  const wib = getWIBParts(now);
  const todayKey = wib.dateKey;
  const tomorrowKey = formatDateKeyOffset(now, 1);

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === "your-gemini-api-key") {
    return runLocalFallbackMealPrepParser(
      rawText,
      todayKey,
      tomorrowKey,
      hasAudio,
      existingSlots
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    const systemPrompt = `Kamu adalah Asisten AI Meal Prep catering (Cece Marlika untuk Paiz) berbahasa Indonesia.
Hari & tanggal saat ini (WIB Asia/Jakarta): ${DAY_NAMES_ID[wib.dayOfWeek]}, ${todayKey} (jam ${wib.hour}:${wib.minute}).
Besok adalah: ${tomorrowKey}.

DAFTAR MENU YANG SUDAH ADA DI BATCH AKTIF:
${formatSlotContext(existingSlots)}

DAFTAR HARI LIBUR MASAK YANG SUDAH ADA:
${formatHolidayContext(existingHolidays)}

TUGASMU:
Dengarkan suara / baca teks user. User bisa:
A) MENAMBAH menu baru / hari libur baru ("slots" & "holidays"), DAN/ATAU
B) MERAPIKAN / MENGELOLA BANYAK MENU SEKALIGUS dalam 1 perintah ("operations") — misalnya menghapus beberapa menu hari ini, menggabungkan 2 slot yang kepisah jadi 1 menu, mengubah status banyak menu sekaligus, mengedit nama menu/tanggal, atau menghapus hari libur!

ATURAN PENTING:
1. "transcript": tuliskan transkrip lengkap suara/teks user.
2. "summary": ringkasan singkat 1 kalimat bahasa Indonesia tentang apa yang akan dilakukan (misal "Menghapus 2 menu hari ini & menambah 1 menu baru").
3. Array "operations" (untuk MENGUBAH / MENGHAPUS / MENGGABUNG data yang SUDAH ADA — gunakan HANYA id/nomor yang benar-benar ada di daftar di atas!):
   - Hapus menu: { "op": "delete_slot", "slot_id": "<id asli>", "slot_number": <nomor>, "label": "#<no> <menu> (<tgl>)" }
     * Jika user bilang "hapus menu hari ini semua" atau "hapus tanggal 16 Desember dulu" atau "hapus #9 dan #10", keluarkan 1 objek delete_slot untuk MASING-MASING slot yang cocok!
   - Gabung 2+ slot jadi 1 menu utuh: { "op": "merge_slots", "slot_ids": ["<id1>", "<id2>"], "slot_numbers": [9, 10], "menu": "<menu gabungan rapi>", "protein": "...", "carbs": "...", "fiber": "...", "meal_date": "YYYY-MM-DD", "meal_time": "Siang", "status": "Terkirim", "label": "Gabung #9 & #10 -> <menu>" }
     * Contoh: "gabungin menu nomor 9 sama 10" atau "gabung menu yang tanggalnya sama hari ini".
   - Ubah / edit menu atau status: { "op": "update_slot", "slot_id": "<id asli>", "slot_number": <no>, "label": "Ubah #<no> -> ...", plus hanya field yang berubah: menu/protein/carbs/fiber/meal_date/meal_time/status/notes }
     * Contoh: "tandai semua menu hari ini terkirim" atau "ubah nomor 5 jadi ayam kecap status dimasak".
   - Hapus hari libur: { "op": "delete_holiday", "holiday_id": "<id asli>", "label": "Hapus libur <tgl>" }
4. Array "slots" (HANYA untuk MENAMBAH menu BARU yang belum ada):
   - ATURAN KERAS PEMISAHAN SLOT: Semua komponen 1 kotak makan (protein + karbo + sayur/serat) untuk tanggal & waktu yang sama WAJIB digabung menjadi **1 slot utuh**! JANGAN dipecah kecuali user menyebut waktu makan berbeda (siang vs malam) atau tanggal berbeda!
   - "meal_date": "YYYY-MM-DD" (hari ini=${todayKey}, besok=${tomorrowKey}).
   - "meal_time": "Pagi" | "Siang" | "Malam" | "Snack" (default "Siang").
   - "menu": nama menu lengkap 1 kotak rapi.
   - "protein", "carbs", "fiber": isi opsional dari menu (kosongkan "" jika tidak disebut).
   - "status": "Belum" | "Dimasak" | "Terkirim" (default "Belum").
   - "notes": catatan tambahan ("" jika tidak ada).
5. Array "holidays" (HANYA untuk MENAMBAH hari libur masak baru):
   - { "holiday_date": "YYYY-MM-DD", "reason": "alasan singkat" }
6. User boleh menggabung beberapa aksi sekaligus dalam 1 kalimat! Contoh: "hapus menu hari ini dulu, terus tambah besok siang nasi merah ayam woku brokoli, sama tanggal 18 libur" -> isi "operations" (delete_slot) + "slots" (menu besok) + "holidays" (18 Des) sekaligus!

KEMBALIKAN HANYA JSON VALID:
{
  "transcript": "string",
  "summary": "string",
  "operations": [],
  "slots": [],
  "holidays": []
}`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (rawText) {
      parts.push({ text: `PERINTAH USER:\n"""\n${rawText}\n"""` });
    } else {
      parts.push({
        text: "Dengarkan rekaman suara user untuk Meal Prep, transkripsikan, dan buat rencana aksi (tambah menu/libur, atau hapus/gabung/ubah menu yang sudah ada) dalam JSON.",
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
      return runLocalFallbackMealPrepParser(
        rawText,
        todayKey,
        tomorrowKey,
        hasAudio,
        existingSlots
      );
    }

    // Strict ID resolution & grounding against real DB rows (zero hallucinated IDs!)
    const slotById = new Map(existingSlots.map((s) => [s.id, s]));
    const slotByNumber = new Map(existingSlots.map((s) => [s.slot_number, s]));
    const holidayById = new Map(existingHolidays.map((h) => [h.id, h]));

    const resolveSlot = (
      id?: string | null,
      num?: number | null
    ): MealPrepSlot | undefined => {
      if (id && slotById.has(id)) return slotById.get(id);
      if (num != null && slotByNumber.has(num)) return slotByNumber.get(num);
      return undefined;
    };

    const operations: MealPrepAiOperation[] = [];
    const seenDeletes = new Set<string>();

    (validated.data.operations || []).forEach((rawOp, idx) => {
      const tempId = `mp-op-${Date.now()}-${idx}`;

      if (rawOp.op === "delete_slot") {
        const target = resolveSlot(rawOp.slot_id, rawOp.slot_number);
        if (!target || seenDeletes.has(target.id)) return;
        seenDeletes.add(target.id);
        operations.push({
          temp_id: tempId,
          op: "delete_slot",
          slot_id: target.id,
          slot_number: target.slot_number,
          label:
            rawOp.label?.trim() ||
            `#${target.slot_number} ${target.menu} (${target.meal_date || "-"} · ${target.meal_time})`,
          reason: rawOp.reason?.trim() || undefined,
        });
        return;
      }

      if (rawOp.op === "update_slot") {
        const target = resolveSlot(rawOp.slot_id, rawOp.slot_number);
        if (!target) return;
        operations.push({
          temp_id: tempId,
          op: "update_slot",
          slot_id: target.id,
          slot_number: target.slot_number,
          label: rawOp.label?.trim() || `Ubah #${target.slot_number} ${target.menu}`,
          meal_date: rawOp.meal_date
            ? normalizeDateStr(rawOp.meal_date, target.meal_date || todayKey)
            : undefined,
          meal_time: rawOp.meal_time || undefined,
          menu: rawOp.menu?.trim() || undefined,
          protein: rawOp.protein != null ? rawOp.protein.trim() : undefined,
          carbs: rawOp.carbs != null ? rawOp.carbs.trim() : undefined,
          fiber: rawOp.fiber != null ? rawOp.fiber.trim() : undefined,
          status: rawOp.status || undefined,
          notes: rawOp.notes != null ? rawOp.notes.trim() : undefined,
        });
        return;
      }

      if (rawOp.op === "merge_slots") {
        const resolvedTargets: MealPrepSlot[] = [];
        for (const sid of rawOp.slot_ids || []) {
          const s = slotById.get(sid);
          if (s && !resolvedTargets.some((x) => x.id === s.id)) {
            resolvedTargets.push(s);
          }
        }
        for (const num of rawOp.slot_numbers || []) {
          const s = slotByNumber.get(num);
          if (s && !resolvedTargets.some((x) => x.id === s.id)) {
            resolvedTargets.push(s);
          }
        }
        if (resolvedTargets.length < 2) return;
        resolvedTargets.sort((a, b) => a.slot_number - b.slot_number);
        const first = resolvedTargets[0];
        const mergedMenu =
          rawOp.menu?.trim() ||
          resolvedTargets.map((s) => s.menu).join(", ");
        const numsLabel = resolvedTargets.map((s) => `#${s.slot_number}`).join(" + ");

        operations.push({
          temp_id: tempId,
          op: "merge_slots",
          slot_ids: resolvedTargets.map((s) => s.id),
          label: rawOp.label?.trim() || `Gabung ${numsLabel} → ${mergedMenu}`,
          meal_date: rawOp.meal_date
            ? normalizeDateStr(rawOp.meal_date, first.meal_date || todayKey)
            : first.meal_date || todayKey,
          meal_time: rawOp.meal_time || first.meal_time,
          menu: mergedMenu,
          protein: rawOp.protein?.trim() || undefined,
          carbs: rawOp.carbs?.trim() || undefined,
          fiber: rawOp.fiber?.trim() || undefined,
          status: rawOp.status || first.status,
          notes: rawOp.notes?.trim() || undefined,
        });
        return;
      }

      if (rawOp.op === "delete_holiday") {
        const target = rawOp.holiday_id ? holidayById.get(rawOp.holiday_id) : undefined;
        if (!target) return;
        operations.push({
          temp_id: tempId,
          op: "delete_holiday",
          holiday_id: target.id,
          label: rawOp.label?.trim() || `Hapus libur ${target.holiday_date} (${target.reason})`,
        });
      }
    });

    const slots: MealPrepVoiceDraftSlot[] = (validated.data.slots || []).map(
      (s, idx) => ({
        temp_id: `mp-slot-${Date.now()}-${idx}`,
        meal_date: normalizeDateStr(s.meal_date || undefined, todayKey),
        meal_time: s.meal_time || "Siang",
        menu: s.menu.trim(),
        protein: (s.protein || "").trim(),
        carbs: (s.carbs || "").trim(),
        fiber: (s.fiber || "").trim(),
        status: s.status || "Belum",
        notes: (s.notes || "").trim(),
      })
    );

    const holidays: MealPrepVoiceDraftHoliday[] = (
      validated.data.holidays || []
    ).map((h, idx) => ({
      temp_id: `mp-hol-${Date.now()}-${idx}`,
      holiday_date: normalizeDateStr(h.holiday_date, todayKey),
      reason: (h.reason || "").trim() || "Libur masak",
    }));

    return {
      transcript: (validated.data.transcript || "").trim() || rawText,
      summary: (validated.data.summary || "").trim() || undefined,
      slots,
      holidays,
      operations,
      engine: "gemini",
    };
  } catch (err) {
    console.error("[MealPrep Voice Parse Error]", err);
    return {
      ...runLocalFallbackMealPrepParser(
        rawText,
        todayKey,
        tomorrowKey,
        hasAudio,
        existingSlots
      ),
      warning: "AI sedang sibuk — hasil sementara dibuat oleh parser lokal.",
    };
  }
}

function runLocalFallbackMealPrepParser(
  rawText: string,
  todayKey: string,
  tomorrowKey: string,
  hasAudio: boolean,
  existingSlots: MealPrepSlot[]
): MealPrepParseResult {
  if (!rawText && hasAudio) {
    return {
      transcript: "(Rekaman suara diterima — AI sedang sibuk)",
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
      operations: [],
      engine: "local-fallback",
      warning: "AI sedang sibuk — silakan edit manual.",
    };
  }

  const lower = rawText.toLowerCase();
  const targetDate = /\bbesok\b/.test(lower) ? tomorrowKey : todayKey;

  // Local fallback: "gabung #9 dan #10" or "gabung menu hari ini"
  if (/\b(gabung|gabungin|satukan|merge)\b/.test(lower)) {
    const nums = Array.from(lower.matchAll(/(?:#|nomor\s*|no\.?\s*|\b)(\d+)\b/g))
      .map((m) => Number(m[1]))
      .filter((n) => n > 0 && n <= 200);
    let targets = existingSlots.filter((s) => nums.includes(s.slot_number));
    if (targets.length < 2 && /\bhari\s*ini\b/.test(lower)) {
      targets = existingSlots.filter((s) => s.meal_date === todayKey);
    }
    if (targets.length >= 2) {
      targets.sort((a, b) => a.slot_number - b.slot_number);
      const mergedMenu = targets.map((t) => t.menu).join(", ");
      const label = `Gabung ${targets.map((t) => `#${t.slot_number}`).join(" + ")} → ${mergedMenu}`;
      return {
        transcript: rawText,
        summary: `Menggabungkan ${targets.length} slot menjadi 1 menu`,
        slots: [],
        holidays: [],
        operations: [
          {
            temp_id: `mp-op-${Date.now()}-0`,
            op: "merge_slots",
            slot_ids: targets.map((t) => t.id),
            label,
            meal_date: targets[0].meal_date || todayKey,
            meal_time: targets[0].meal_time,
            menu: mergedMenu,
            status: targets[0].status,
          },
        ],
        engine: "local-fallback",
      };
    }
  }

  // Local fallback: "hapus hari ini" or "hapus #9 #10"
  if (/\b(hapus|buang|batalkan|delete)\b/.test(lower)) {
    const ops: MealPrepAiOperation[] = [];
    const numMatches = Array.from(lower.matchAll(/(?:#|nomor\s*|no\.?\s*)(\d+)/g));
    if (numMatches.length > 0) {
      for (const m of numMatches) {
        const n = Number(m[1]);
        const target = existingSlots.find((s) => s.slot_number === n);
        if (target && !ops.some((o) => o.op === "delete_slot" && o.slot_id === target.id)) {
          ops.push({
            temp_id: `mp-op-${Date.now()}-${ops.length}`,
            op: "delete_slot",
            slot_id: target.id,
            slot_number: target.slot_number,
            label: `#${target.slot_number} ${target.menu}`,
          });
        }
      }
    } else if (/\bhari\s*ini\b/.test(lower)) {
      for (const s of existingSlots.filter((x) => x.meal_date === todayKey)) {
        ops.push({
          temp_id: `mp-op-${Date.now()}-${ops.length}`,
          op: "delete_slot",
          slot_id: s.id,
          slot_number: s.slot_number,
          label: `#${s.slot_number} ${s.menu} (${todayKey})`,
        });
      }
    }

    if (ops.length > 0) {
      return {
        transcript: rawText,
        summary: `Menghapus ${ops.length} menu`,
        slots: [],
        holidays: [],
        operations: ops,
        engine: "local-fallback",
      };
    }
  }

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
      operations: [],
      engine: "local-fallback",
    };
  }

  const status: MealStatus = /\b(terkirim|dikirim|diantar)\b/.test(lower)
    ? "Terkirim"
    : /\b(dimasak|masak)\b/.test(lower)
      ? "Dimasak"
      : "Belum";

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
    operations: [],
    engine: "local-fallback",
  };
}
