import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type {
  Category,
  CategoryColor,
  CustomTemplateType,
  GymExercise,
  TriagePreviewItem,
  Wallet,
} from "../types";
import {
  calculateEstimated1RM,
  getWIBParts,
  normalizeExerciseName,
  slugify,
} from "../utils";
import {
  generateContentResilient,
  normalizeGeminiMimeType,
} from "./gemini-helper";

export interface TriageMediaBinary {
  mimeType: string;
  base64: string;
  mediaType: "image" | "audio" | "file";
  fileName?: string;
}

const SuggestedCategorySchema = z
  .object({
    name: z.string(),
    slug: z.string().optional(),
    icon: z.string().optional(),
    color: z.string().optional(),
    template_type: z
      .enum(["notes", "checklist", "tracker", "collection"])
      .optional(),
    ai_description: z.string().optional(),
  })
  .nullable()
  .optional();

const TriageItemSchema = z.object({
  category_slug: z.string().default("keseharian"),
  suggested_category: SuggestedCategorySchema,
  title: z.string().min(1),
  content_md: z.string().default(""),
  ai_summary: z.string().nullable().optional(),
  occurred_at: z.string().optional(),
  tags: z.array(z.string()).default([]),
  metadata: z.record(z.string(), z.unknown()).default({}),
  finance: z
    .object({
      tx_type: z.enum(["expense", "income"]).default("expense"),
      amount_idr: z.number().nonnegative().default(0),
      wallet_name: z.string().default("QRIS / GoPay"),
      sub_category: z.string().default("Lainnya"),
      merchant: z.string().default(""),
    })
    .nullable()
    .optional(),
  gym: z
    .object({
      split_name: z.string().default("Workout"),
      exercises: z
        .array(
          z.object({
            exercise_name: z.string(),
            sets: z.number().int().positive().default(3),
            reps: z.number().int().positive().default(8),
            weight_kg: z.number().nonnegative().default(0),
            notes: z.string().optional(),
          })
        )
        .default([]),
    })
    .nullable()
    .optional(),
  schedule: z
    .object({
      schedule_kind: z
        .enum(["recurring_class", "one_time_event", "deadline"])
        .default("one_time_event"),
      day_of_week: z.number().int().min(0).max(6).nullable().optional(),
      start_time: z.string().nullable().optional(),
      end_time: z.string().nullable().optional(),
      due_at: z.string().nullable().optional(),
      location: z.string().optional(),
      instructor: z.string().optional(),
      is_completed: z.boolean().default(false),
    })
    .nullable()
    .optional(),
  attach_media_indices: z.array(z.number().int().nonnegative()).default([]),
  extracted_text: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).optional(),
});

const TriageResponseSchema = z.object({
  items: z.array(TriageItemSchema).default([]),
});

const VALID_COLORS: CategoryColor[] = [
  "sky",
  "emerald",
  "orange",
  "indigo",
  "violet",
  "amber",
  "rose",
  "teal",
  "slate",
];

function sanitizeColor(c?: string): CategoryColor {
  if (c && VALID_COLORS.includes(c as CategoryColor)) return c as CategoryColor;
  return "teal";
}

function enrichPreviewItems(
  rawItems: z.infer<typeof TriageItemSchema>[],
  categories: Category[],
  mediaCount: number
): TriagePreviewItem[] {
  const validSlugs = new Set(categories.map((c) => c.slug));
  const nowIso = new Date().toISOString();

  return rawItems.map((item, idx) => {
    const slug = validSlugs.has(item.category_slug)
      ? item.category_slug
      : item.suggested_category
        ? slugify(item.suggested_category.slug || item.suggested_category.name)
        : "keseharian";

    let gym: TriagePreviewItem["gym"] = null;
    if (item.gym && item.gym.exercises.length > 0) {
      const exercises: GymExercise[] = item.gym.exercises.map((ex, i) => ({
        exercise_name: ex.exercise_name.trim(),
        normalized_name: normalizeExerciseName(ex.exercise_name),
        sets: Math.max(1, Math.round(ex.sets || 1)),
        reps: Math.max(1, Math.round(ex.reps || 1)),
        weight_kg: Number(ex.weight_kg || 0),
        estimated_1rm: calculateEstimated1RM(
          Number(ex.weight_kg || 0),
          Math.max(1, Math.round(ex.reps || 1))
        ),
        is_pr: false,
        notes: ex.notes || "",
        sort_order: i,
      }));
      const totalVolume = exercises.reduce(
        (sum, ex) => sum + ex.sets * ex.reps * ex.weight_kg,
        0
      );
      gym = {
        split_name: item.gym.split_name || "Workout",
        total_volume: Math.round(totalVolume),
        exercises,
      };
    }

    const validMediaIndices = (item.attach_media_indices || []).filter(
      (mIdx) => mIdx >= 0 && mIdx < mediaCount
    );
    if (validMediaIndices.length === 0 && mediaCount > 0 && rawItems.length === 1) {
      for (let m = 0; m < mediaCount; m++) validMediaIndices.push(m);
    }

    const suggested = item.suggested_category?.name
      ? {
          name: item.suggested_category.name,
          slug: slugify(
            item.suggested_category.slug || item.suggested_category.name
          ),
          icon: item.suggested_category.icon || "Sparkles",
          color: sanitizeColor(item.suggested_category.color),
          template_type: (item.suggested_category.template_type ||
            "notes") as CustomTemplateType,
          ai_description:
            item.suggested_category.ai_description ||
            `Catatan seputar ${item.suggested_category.name}`,
        }
      : null;

    let occurredAt = nowIso;
    if (item.occurred_at) {
      const parsed = new Date(item.occurred_at);
      if (!Number.isNaN(parsed.getTime())) {
        occurredAt = parsed.toISOString();
      }
    }

    return {
      temp_id: `draft-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      category_slug: validSlugs.has(slug) ? slug : "keseharian",
      suggested_category: suggested,
      approve_new_category: Boolean(suggested),
      title: item.title.trim(),
      content_md: item.content_md || "",
      ai_summary: item.ai_summary || null,
      occurred_at: occurredAt,
      tags: (item.tags || []).slice(0, 6),
      metadata: item.metadata || {},
      finance: item.finance
        ? {
            tx_type: item.finance.tx_type,
            amount_idr: Math.round(item.finance.amount_idr || 0),
            wallet_name: item.finance.wallet_name || "QRIS / GoPay",
            sub_category: item.finance.sub_category || "Lainnya",
            merchant: item.finance.merchant || item.title,
          }
        : null,
      gym,
      schedule: item.schedule
        ? {
            schedule_kind: item.schedule.schedule_kind,
            day_of_week: item.schedule.day_of_week ?? null,
            start_time: item.schedule.start_time ?? null,
            end_time: item.schedule.end_time ?? null,
            due_at: item.schedule.due_at ?? null,
            location: item.schedule.location || "",
            instructor: item.schedule.instructor || "",
            is_completed: Boolean(item.schedule.is_completed),
          }
        : null,
      attach_media_indices: validMediaIndices,
      extracted_text: item.extracted_text || null,
      confidence: item.confidence ?? 0.9,
    };
  });
}

/**
 * Primary Gemini 2.5 Flash Multimodal Chaos-to-Order Triage Engine.
 * Falls back seamlessly to smart Indonesian deterministic parser if GEMINI_API_KEY is not configured.
 */
export async function runMultimodalTriage(params: {
  rawText: string;
  mediaBinaries: TriageMediaBinary[];
  categories: Category[];
  wallets: Wallet[];
}): Promise<{
  items: TriagePreviewItem[];
  engine: "gemini" | "local-fallback";
  warning?: string;
}> {
  const { rawText, mediaBinaries, categories, wallets } = params;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === "your-gemini-api-key") {
    return {
      items: runSmartLocalFallbackTriage(rawText, mediaBinaries, categories, wallets),
      engine: "local-fallback",
      warning:
        "GEMINI_API_KEY belum diisi — menggunakan parser lokal pintar. Pasang GEMINI_API_KEY untuk transkrip audio VN & OCR foto penuh.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const wib = getWIBParts(new Date());

    const categorySpec = categories
      .map(
        (c) =>
          `- slug: "${c.slug}" | nama: "${c.name}" | template: "${c.template_type}" | deskripsi: ${c.ai_description}`
      )
      .join("\n");

    const walletSpec = wallets.map((w) => w.name).join(", ");

    const systemPrompt = `Kamu adalah otak pengatur catatan pribadi "Catatin" untuk Faiz (berbahasa Indonesia santai/formal, zona waktu Asia/Jakarta WIB).
Tanggal & waktu saat ini (WIB): ${wib.dateKey} pukul ${wib.hour}:${wib.minute} (day_of_week: ${wib.dayOfWeek}, 0=Minggu..6=Sabtu).

TUGAS UTAMA:
1. Terima input mentah yang mungkin campur aduk (teks berantakan, transkrip suara/voice note, foto struk belanja, foto papan tulis/materi, screenshot jadwal).
2. Jika ada AUDIO (voice note), dengarkan & transkripsikan isinya secara akurat di field "extracted_text" lalu pecah jadi catatan terstruktur.
3. Jika ada GAMBAR (foto/screenshot):
   - Jika struk belanja -> baca merchant, item, total nominal IDR (angka penuh, misal 28000 bukan 28), metode bayar -> masukkan ke kategori "keuangan".
   - Jika papan tulis / slide kuliah / buku -> baca teks & rangkum rapi dalam Markdown + ringkasan poin penting -> masukkan ke kategori "materi".
   - Jika screenshot jadwal kuliah/acara -> ekstrak hari, jam, ruang, mata kuliah -> masukkan ke kategori "jadwal".
   - Sertakan transkrip/OCR singkat di "extracted_text" dan indeks media (0-based) di "attach_media_indices".
4. PECAH MULTI-KONTEKS: Jika dalam 1 input ada beberapa topik berbeda (misal beli kopi + latihan gym + jadwal kelas besok), WAJIB pecah menjadi item-item terpisah di array "items".
5. TANGGAL & WAKTU RELATIF: Konversi "tadi", "hari ini", "kemarin", "besok", "jumat depan" ke ISO 8601 lengkap dengan offset +07:00 berdasarkan waktu saat ini (${wib.dateKey}).
6. JANGAN PERNAH memproses atau menyimpan password/PIN jika tidak sengaja ada — abaikan password tersebut dan beri catatan kecil untuk menyimpannya di Brankas.

KATEGORI TERSEDIA:
${categorySpec}

DOMPET / METODE BAYAR TERSEDIA:
${walletSpec}

ATURAN STRUKTUR PER KATEGORI:
- Jika category_slug == "keuangan": WAJIB isi objek "finance" { tx_type ("expense"|"income"), amount_idr (number penuh, misal "28rb" -> 28000, "1.5jt" -> 1500000), wallet_name (pilih terdekat dari daftar dompet), sub_category, merchant }.
- Jika category_slug == "gym": WAJIB isi objek "gym" { split_name, exercises: [{ exercise_name, sets, reps, weight_kg, notes }] }. Pecah setiap gerakan (misal "bench press 60kg 3x8" -> sets: 3, reps: 8, weight_kg: 60).
- Jika category_slug == "jadwal": WAJIB isi objek "schedule" { schedule_kind ("recurring_class"|"one_time_event"|"deadline"), day_of_week (0-6 jika recurring), start_time ("HH:mm"), end_time ("HH:mm"), due_at (ISO +07:00 jika deadline/event), location, instructor, is_completed: false }.
- Jika category_slug == "materi": isi "metadata.subject" (nama mata kuliah/topik), "content_md" (catatan Markdown rapi terstruktur), dan "ai_summary" (ringkasan 1-2 kalimat).
- Jika category_slug == "keseharian": isi "metadata.mood" (opsional: "senang"|"tenang"|"capek"|"fokus"|"stres"), "content_md" rapi.
- Jika masuk kategori custom:
  * template "checklist" -> metadata: { is_completed: false, priority: "low"|"medium"|"high", due_at: ISO|null }
  * template "tracker" -> metadata: { numeric_value: number, unit: string }
  * template "collection" -> metadata: { url: string, collection_status: "wishlist"|"in_progress"|"done", rating: number }
- USULAN KATEGORI BARU: Hanya jika konten benar-benar topik spesifik berulang yang TIDAK cocok ke kategori mana pun yang ada (dan bukan sekadar curhat harian biasa), isi "suggested_category": { name, slug, icon, color, template_type, ai_description }. Jika sudah cocok kategori yang ada, set "suggested_category": null.

KEMBALIKAN HANYA JSON VALID dengan struktur:
{
  "items": [
    {
      "category_slug": "string",
      "suggested_category": null | { "name": "string", "slug": "string", "icon": "Sparkles", "color": "teal", "template_type": "notes|checklist|tracker|collection", "ai_description": "string" },
      "title": "Judul singkat & jelas",
      "content_md": "Isi rapi dalam Markdown",
      "ai_summary": "Ringkasan 1 kalimat atau null",
      "occurred_at": "YYYY-MM-DDTHH:mm:ss+07:00",
      "tags": ["tag1", "tag2"],
      "metadata": {},
      "finance": null,
      "gym": null,
      "schedule": null,
      "attach_media_indices": [0],
      "extracted_text": "Transkrip audio / teks OCR gambar jika ada, atau null",
      "confidence": 0.95
    }
  ]
}`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (rawText.trim()) {
      parts.push({
        text: `INPUT TEKS PENGGUNA:\n"""\n${rawText.trim()}\n"""`,
      });
    } else {
      parts.push({
        text: "Pengguna mengirim media tanpa teks tambahan. Analisis media di bawah (transkrip audio / OCR gambar) dan masukkan ke kategori yang paling tepat.",
      });
    }

    mediaBinaries.forEach((m, index) => {
      parts.push({
        text: `[Lampiran Media index=${index}, tipe=${m.mediaType}, file=${m.fileName || "attachment"}]`,
      });
      parts.push({
        inlineData: {
          mimeType: normalizeGeminiMimeType(m.mimeType),
          data: m.base64,
        },
      });
    });

    const response = await generateContentResilient(
      ai,
      {
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      },
      modelName
    );

    const rawJsonText = response.text?.trim() || "{}";
    const parsedJson = JSON.parse(rawJsonText);
    const validated = TriageResponseSchema.safeParse(parsedJson);

    if (!validated.success || validated.data.items.length === 0) {
      return {
        items: runSmartLocalFallbackTriage(rawText, mediaBinaries, categories, wallets),
        engine: "local-fallback",
        warning:
          "Respons AI tidak lengkap — dialihkan ke parser lokal agar catatan tetap aman.",
      };
    }

    return {
      items: enrichPreviewItems(
        validated.data.items,
        categories,
        mediaBinaries.length
      ),
      engine: "gemini",
    };
  } catch (err) {
    console.error("[Catatin Triage Error]", err);
    return {
      items: runSmartLocalFallbackTriage(rawText, mediaBinaries, categories, wallets),
      engine: "local-fallback",
      warning:
        "Koneksi Gemini sedang sibuk — hasil sementara dibuat dengan parser lokal.",
    };
  }
}

/**
 * Smart Indonesian deterministic multi-context parser for local preview & API failure fallback.
 */
export function runSmartLocalFallbackTriage(
  rawText: string,
  mediaBinaries: TriageMediaBinary[],
  categories: Category[],
  wallets: Wallet[]
): TriagePreviewItem[] {
  const now = new Date();
  const text = rawText.trim();

  if (!text && mediaBinaries.length > 0) {
    const first = mediaBinaries[0];
    const isAudio = first.mediaType === "audio";
    return [
      {
        temp_id: `draft-${Date.now()}-0`,
        category_slug: "keseharian",
        suggested_category: null,
        approve_new_category: false,
        title: isAudio ? "Rekaman Suara Baru" : "Foto / Screenshot Baru",
        content_md: isAudio
          ? "Rekaman suara tersimpan. Tambahkan `GEMINI_API_KEY` untuk transkrip otomatis."
          : "Lampiran gambar tersimpan. Tambahkan `GEMINI_API_KEY` untuk OCR & ekstraksi otomatis.",
        ai_summary: null,
        occurred_at: now.toISOString(),
        tags: [isAudio ? "voice-note" : "foto"],
        metadata: {},
        finance: null,
        gym: null,
        schedule: null,
        attach_media_indices: mediaBinaries.map((_, i) => i),
        extracted_text: null,
        confidence: 0.75,
      },
    ];
  }

  // Split messy dump by newlines or clause connectors (", terus ", "; ", ", besok ", " oiya ", " btw ")
  const chunks = text
    .split(
      /(?:\r?\n+|(?:\s*,\s*(?:terus|trus|oiya|oh\s*iya|btw|sama\s+inget|dan\s+jangan\s+lupa)\s+)|(?:\s*,\s*(?=(?:besok|kemarin|lusa|deadline|kelas|kuliah|jadwal)\b))|\s*;\s*)/i
    )
    .map((c) => c.trim())
    .filter((c) => c.length > 2);

  const segments = chunks.length > 0 ? chunks : [text];
  const defaultWallet = wallets.find((w) => w.is_default)?.name || "QRIS / GoPay";
  const results: TriagePreviewItem[] = [];

  segments.forEach((seg, idx) => {
    const lower = seg.toLowerCase();
    const itemDate = new Date(now);
    if (/\bbesok\b/.test(lower)) itemDate.setDate(itemDate.getDate() + 1);
    if (/\bkemarin\b/.test(lower)) itemDate.setDate(itemDate.getDate() - 1);

    // 1. Detect Finance (nominal like 28rb, 25k, 150.000, Rp 50000, 1.5jt)
    const moneyMatch = seg.match(
      /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)\b|(?:rp\.?\s*)(\d{4,}(?:\.\d{3})*)/i
    );
    const hasFinanceCue =
      Boolean(moneyMatch) &&
      /(?:beli|jajan|bayar|kopi|makan|minum|ongkir|bensin|parkir|transfer|gaji|masuk|dapat|dpt|uang|topup|qris|gopay|bca|ovo|cash|shopeepay|belanja|whey|laundry)/i.test(
        lower
      );

    // 2. Detect Gym (sets x reps or exercise names + kg)
    const gymRegex =
      /([a-zA-Z\s]+?)\s*(?:tembus\s*)?(\d+(?:[.,]\d+)?)\s*kg\s*(\d+)\s*[xX×]\s*(\d+)|([a-zA-Z\s]+?)\s*(\d+)\s*[xX×]\s*(\d+)\s*(?:@|di)?\s*(\d+(?:[.,]\d+)?)\s*kg/gi;
    const gymMatches = [...seg.matchAll(gymRegex)];
    const hasGymCue =
      gymMatches.length > 0 ||
      /\b(bench\s*press|squat|deadlift|incline|lat\s*pulldown|pull\s*up|bicep\s*curl|leg\s*press|shoulder\s*press|gym|ngegym)\b/i.test(
        lower
      );

    // 3. Detect Schedule / Class / Deadline
    const hasScheduleCue =
      /\b(kelas|kuliah|jadwal|matkul|ruang|r\.\s*\d+|deadline|tugas|kuis|ujian|uts|uas|rapat|meeting)\b/i.test(
        lower
      );

    // 4. Detect Study / Materi
    const hasStudyCue =
      /\b(materi|catatan\s*kuliah|rumus|algoritma|teori|bab\s*\d+|rangkuman|papan\s*tulis|slide|dosen\s*jelasin)\b/i.test(
        lower
      );

    if (hasFinanceCue && moneyMatch) {
      let amount = 0;
      if (moneyMatch[1]) {
        const base = Number(moneyMatch[1].replace(",", "."));
        const unit = (moneyMatch[2] || "").toLowerCase();
        if (unit === "jt" || unit === "juta") amount = Math.round(base * 1_000_000);
        else amount = Math.round(base * 1_000);
      } else if (moneyMatch[3]) {
        amount = Number(moneyMatch[3].replace(/\./g, ""));
      }

      const isIncome = /\b(gaji|masuk|dapat|dpt|terima|uang\s*saku|bonus|dibayar)\b/i.test(
        lower
      );

      let walletName = defaultWallet;
      for (const w of wallets) {
        const wTokens = w.name.toLowerCase().split(/[\s/]+/);
        if (wTokens.some((tok) => tok.length >= 3 && lower.includes(tok))) {
          walletName = w.name;
          break;
        }
      }

      let subCat = isIncome ? "Pemasukan / Gaji" : "Lainnya";
      if (/kopi|coffee|latte|matcha|kenangan|fore|starbucks/.test(lower)) subCat = "Ngopi";
      else if (/makan|ayam|nasi|bakso|mie|warteg|sate|minum/.test(lower)) subCat = "Makan & Minum";
      else if (/bensin|gojek|grab|parkir|ojol|kereta|trans/.test(lower)) subCat = "Transportasi";
      else if (/gym|whey|creatine|suplemen/.test(lower)) subCat = "Gym & Kesehatan";
      else if (/buku|print|fotokopi|kuliah/.test(lower)) subCat = "Kuliah & Buku";

      const cleanTitle = seg
        .replace(/^(?:tadi\s*|barusan\s*|habis\s*|abis\s*)+/i, "")
        .slice(0, 64);

      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "keuangan",
        suggested_category: null,
        approve_new_category: false,
        title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
        content_md: seg,
        ai_summary: null,
        occurred_at: itemDate.toISOString(),
        tags: [subCat.toLowerCase().split(" ")[0]],
        metadata: {},
        finance: {
          tx_type: isIncome ? "income" : "expense",
          amount_idr: amount,
          wallet_name: walletName,
          sub_category: subCat,
          merchant: cleanTitle,
        },
        gym: null,
        schedule: null,
        attach_media_indices: idx === 0 && mediaBinaries.length > 0 ? [0] : [],
        extracted_text: null,
        confidence: 0.88,
      });
      return;
    }

    if (hasGymCue) {
      const exercises: GymExercise[] = gymMatches.map((m, i) => {
        const rawName = (m[1] || m[5] || "Latihan")
          .replace(/^(?:tadi|sore|pagi|malam|latihan|ngegym|sama|dan|plus|terus|lalu)\s+/gi, "")
          .replace(/^(?:tadi|sore|pagi|malam|latihan|ngegym|sama|dan|plus|terus|lalu)\s+/gi, "")
          .trim();
        const weight = Number((m[2] || m[8] || "0").replace(",", "."));
        const sets = Number(m[3] || m[6] || "3");
        const reps = Number(m[4] || m[7] || "8");
        const name = rawName
          ? rawName
              .replace(/\bdb\b/gi, "Dumbbell")
              .replace(/\bbb\b/gi, "Barbell")
              .replace(/\b\w/g, (l) => l.toUpperCase())
          : "Latihan";
        return {
          exercise_name: name,
          normalized_name: normalizeExerciseName(name),
          sets,
          reps,
          weight_kg: weight,
          estimated_1rm: calculateEstimated1RM(weight, reps),
          is_pr: false,
          notes: "",
          sort_order: i,
        };
      });

      if (exercises.length === 0) {
        exercises.push({
          exercise_name: "Workout Session",
          normalized_name: "workout session",
          sets: 3,
          reps: 10,
          weight_kg: 0,
          estimated_1rm: 0,
          is_pr: false,
          notes: seg,
          sort_order: 0,
        });
      }

      const splitName = /bench|chest|incline|push|tricep|shoulder/i.test(lower)
        ? "Push Day"
        : /pull|back|row|lat|bicep|deadlift/i.test(lower)
          ? "Pull Day"
          : /squat|leg|calf|hamstring|quad/i.test(lower)
            ? "Leg Day"
            : "Workout";

      const totalVol = exercises.reduce(
        (sum, ex) => sum + ex.sets * ex.reps * ex.weight_kg,
        0
      );

      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "gym",
        suggested_category: null,
        approve_new_category: false,
        title: `${splitName} — ${exercises.map((e) => e.exercise_name).join(", ")}`.slice(
          0,
          72
        ),
        content_md: seg,
        ai_summary: `${exercises.length} gerakan, total volume ${Math.round(totalVol)} kg`,
        occurred_at: itemDate.toISOString(),
        tags: ["gym", splitName.toLowerCase().split(" ")[0]],
        metadata: {},
        finance: null,
        gym: {
          split_name: splitName,
          total_volume: Math.round(totalVol),
          exercises,
        },
        schedule: null,
        attach_media_indices: [],
        extracted_text: null,
        confidence: 0.9,
      });
      return;
    }

    if (hasScheduleCue) {
      const isDeadline = /\b(deadline|tugas|laporan|dikumpulin|submit|kumpul)\b/i.test(
        lower
      );
      const timeMatch = seg.match(/(?:jam|pukul)\s*(\d{1,2})(?:[:.](\d{2}))?/i);
      const startTime = timeMatch
        ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2] || "00"}`
        : null;
      const roomMatch = seg.match(/(?:ruang|r\.?)\s*([a-zA-Z0-9.-]+)/i);

      const dayMap: Record<string, number> = {
        minggu: 0,
        senin: 1,
        selasa: 2,
        rabu: 3,
        kamis: 4,
        jumat: 5,
        sabtu: 6,
      };
      let dayOfWeek: number | null = null;
      for (const [dName, dIdx] of Object.entries(dayMap)) {
        if (lower.includes(dName)) {
          dayOfWeek = dIdx;
          break;
        }
      }

      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "jadwal",
        suggested_category: null,
        approve_new_category: false,
        title: seg.slice(0, 68).replace(/^\w/, (c) => c.toUpperCase()),
        content_md: seg,
        ai_summary: null,
        occurred_at: itemDate.toISOString(),
        tags: [isDeadline ? "deadline" : "jadwal"],
        metadata: {},
        finance: null,
        gym: null,
        schedule: {
          schedule_kind: isDeadline
            ? "deadline"
            : /\btiap\b|\bsetiap\b|\brutin\b/i.test(lower)
              ? "recurring_class"
              : "one_time_event",
          day_of_week: dayOfWeek,
          start_time: startTime,
          end_time: null,
          due_at: itemDate.toISOString(),
          location: roomMatch ? `Ruang ${roomMatch[1]}` : "",
          instructor: "",
          is_completed: false,
        },
        attach_media_indices: [],
        extracted_text: null,
        confidence: 0.86,
      });
      return;
    }

    if (hasStudyCue) {
      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "materi",
        suggested_category: null,
        approve_new_category: false,
        title: seg.slice(0, 64).replace(/^\w/, (c) => c.toUpperCase()),
        content_md: seg,
        ai_summary: seg.slice(0, 120),
        occurred_at: itemDate.toISOString(),
        tags: ["materi"],
        metadata: { subject: "Umum" },
        finance: null,
        gym: null,
        schedule: null,
        attach_media_indices: idx === 0 && mediaBinaries.length > 0 ? [0] : [],
        extracted_text: null,
        confidence: 0.84,
      });
      return;
    }

    // Check if matches any custom category name or ai_description keywords
    const customMatch = categories.find(
      (c) =>
        !c.is_system &&
        (lower.includes(c.name.toLowerCase()) ||
          c.ai_description
            .toLowerCase()
            .split(/\W+/)
            .filter((w) => w.length >= 4)
            .some((w) => lower.includes(w)))
    );

    results.push({
      temp_id: `draft-${Date.now()}-${idx}`,
      category_slug: customMatch ? customMatch.slug : "keseharian",
      suggested_category: null,
      approve_new_category: false,
      title: seg.slice(0, 64).replace(/^\w/, (c) => c.toUpperCase()),
      content_md: seg,
      ai_summary: null,
      occurred_at: itemDate.toISOString(),
      tags: customMatch ? [customMatch.slug] : ["harian"],
      metadata:
        customMatch?.template_type === "checklist"
          ? { is_completed: false, priority: "medium" }
          : customMatch?.template_type === "collection"
            ? { collection_status: "wishlist" }
            : {},
      finance: null,
      gym: null,
      schedule: null,
      attach_media_indices: idx === 0 && mediaBinaries.length > 0 ? [0] : [],
      extracted_text: null,
      confidence: 0.8,
    });
  });

  return results;
}
