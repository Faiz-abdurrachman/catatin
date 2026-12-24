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

const nullishStr = () =>
  z
    .string()
    .nullish()
    .transform((v) => (typeof v === "string" ? v : undefined));

const nullishStrDefault = (fallback: string) =>
  z
    .string()
    .nullish()
    .transform((v) => (typeof v === "string" && v.trim() ? v : fallback));

const nullishNumDefault = (fallback: number) =>
  z
    .number()
    .nullish()
    .transform((v) => (typeof v === "number" && Number.isFinite(v) ? v : fallback));

const SuggestedCategorySchema = z
  .object({
    name: z.string(),
    slug: nullishStr(),
    icon: nullishStr(),
    color: nullishStr(),
    template_type: z
      .enum(["notes", "checklist", "tracker", "collection"])
      .nullish()
      .transform((v) => v ?? undefined),
    ai_description: nullishStr(),
  })
  .nullish()
  .transform((v) => v ?? null);

const TriageItemSchema = z.object({
  category_slug: nullishStrDefault("keseharian"),
  suggested_category: SuggestedCategorySchema,
  title: z.string().min(1),
  content_md: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
  ai_summary: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  occurred_at: nullishStr(),
  tags: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  metadata: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((v) => v ?? {}),
  finance: z
    .object({
      tx_type: z
        .enum(["expense", "income"])
        .nullish()
        .transform((v) => v ?? "expense"),
      amount_idr: nullishNumDefault(0).transform((v) => Math.max(0, v)),
      wallet_name: nullishStrDefault("QRIS / GoPay"),
      sub_category: nullishStrDefault("Lainnya"),
      merchant: z
        .string()
        .nullish()
        .transform((v) => v ?? ""),
    })
    .nullish()
    .transform((v) => v ?? null),
  gym: z
    .object({
      split_name: nullishStrDefault("Workout"),
      exercises: z
        .array(
          z.object({
            exercise_name: z.string(),
            sets: nullishNumDefault(3).transform((v) => Math.max(1, Math.round(v))),
            reps: nullishNumDefault(8).transform((v) => Math.max(1, Math.round(v))),
            weight_kg: nullishNumDefault(0).transform((v) => Math.max(0, v)),
            notes: nullishStr(),
          })
        )
        .nullish()
        .transform((v) => v ?? []),
    })
    .nullish()
    .transform((v) => v ?? null),
  schedule: z
    .object({
      schedule_kind: z
        .enum(["recurring_class", "one_time_event", "deadline"])
        .nullish()
        .transform((v) => v ?? "one_time_event"),
      day_of_week: z
        .number()
        .int()
        .min(0)
        .max(6)
        .nullish()
        .transform((v) => v ?? null),
      start_time: z
        .string()
        .nullish()
        .transform((v) => v ?? null),
      end_time: z
        .string()
        .nullish()
        .transform((v) => v ?? null),
      due_at: z
        .string()
        .nullish()
        .transform((v) => v ?? null),
      location: nullishStr(),
      instructor: nullishStr(),
      is_completed: z
        .boolean()
        .nullish()
        .transform((v) => Boolean(v)),
    })
    .nullish()
    .transform((v) => v ?? null),
  attach_media_indices: z
    .array(z.number().int().nonnegative())
    .nullish()
    .transform((v) => v ?? []),
  extracted_text: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .nullish()
    .transform((v) => v ?? undefined),
});

const TriageResponseSchema = z.object({
  items: z
    .array(TriageItemSchema)
    .nullish()
    .transform((v) => v ?? []),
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

const VALID_COMPETITION_STATUSES = new Set([
  "wishlist",
  "registered",
  "submitted",
  "won",
  "expired",
]);

const VALID_COLLECTION_STATUSES = new Set(["wishlist", "in_progress", "done"]);

function sanitizeColor(c?: string): CategoryColor {
  if (c && VALID_COLORS.includes(c as CategoryColor)) return c as CategoryColor;
  return "teal";
}

function isValidIsoDateOnly(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function sanitizeMetadata(
  rawMeta: Record<string, unknown>,
  slug: string,
  todayDateKey: string
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawMeta || {})) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (!trimmed) continue;
      clean[k] = trimmed;
    } else {
      clean[k] = v;
    }
  }

  if (slug === "lomba") {
    const deadline = isValidIsoDateOnly(clean.deadline)
      ? clean.deadline.trim()
      : undefined;
    const eventDate = isValidIsoDateOnly(clean.event_date)
      ? clean.event_date.trim()
      : undefined;
    const checkDate = deadline || eventDate;
    const rawStatus =
      typeof clean.competition_status === "string"
        ? clean.competition_status.toLowerCase()
        : undefined;

    if (rawStatus && VALID_COMPETITION_STATUSES.has(rawStatus)) {
      if (
        rawStatus === "wishlist" &&
        checkDate &&
        checkDate < todayDateKey
      ) {
        clean.competition_status = "expired";
      } else {
        clean.competition_status = rawStatus;
      }
    } else {
      clean.competition_status =
        checkDate && checkDate < todayDateKey ? "expired" : "wishlist";
    }
  }

  if (slug === "skills") {
    const rawCol =
      typeof clean.collection_status === "string"
        ? clean.collection_status.toLowerCase()
        : undefined;
    clean.collection_status =
      rawCol && VALID_COLLECTION_STATUSES.has(rawCol) ? rawCol : "wishlist";
    if (!clean.topic) {
      clean.topic = "Knowledge";
    }
  }

  return clean;
}

function enrichPreviewItems(
  rawItems: z.infer<typeof TriageItemSchema>[],
  categories: Category[],
  mediaCount: number
): TriagePreviewItem[] {
  const validSlugs = new Set(categories.map((c) => c.slug));
  const now = new Date();
  const nowIso = now.toISOString();
  const todayDateKey = getWIBParts(now).dateKey;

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
    if (validMediaIndices.length === 0 && mediaCount > 0) {
      if (rawItems.length === 1) {
        for (let m = 0; m < mediaCount; m++) validMediaIndices.push(m);
      } else if (idx === 0 && (slug === "lomba" || slug === "skills")) {
        validMediaIndices.push(0);
      }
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

    const resolvedSlug = validSlugs.has(slug) ? slug : "keseharian";

    return {
      temp_id: `draft-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      category_slug: resolvedSlug,
      suggested_category: suggested,
      approve_new_category: Boolean(suggested),
      title: item.title.trim(),
      content_md: item.content_md || "",
      ai_summary: item.ai_summary || null,
      occurred_at: occurredAt,
      tags: (item.tags || []).slice(0, 6),
      metadata: sanitizeMetadata(item.metadata || {}, resolvedSlug, todayDateKey),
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
  enrichedContext?: string;
  mediaBinaries: TriageMediaBinary[];
  categories: Category[];
  wallets: Wallet[];
}): Promise<{
  items: TriagePreviewItem[];
  engine: "gemini" | "local-fallback";
  warning?: string;
}> {
  const { rawText, enrichedContext, mediaBinaries, categories, wallets } = params;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === "your-gemini-api-key") {
    return {
      items: runSmartLocalFallbackTriage(
        rawText,
        mediaBinaries,
        categories,
        wallets,
        enrichedContext
      ),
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
1. Terima input mentah yang mungkin campur aduk (teks berantakan, link Instagram/YouTube/Devpost/DoraHacks/GitHub, transkrip suara/voice note, foto struk belanja, poster lomba, foto papan tulis/materi, screenshot jadwal).
2. Jika ada AUDIO (voice note), dengarkan & transkripsikan isinya secara akurat di field "extracted_text" lalu pecah jadi catatan terstruktur.
3. Jika ada GAMBAR (foto/screenshot/poster dari link):
   - Jika poster lomba / hackathon / kompetisi / beasiswa -> lakukan OCR menyeluruh untuk membaca nama lomba, penyelenggara, tanggal acara, deadline pendaftaran, lokasi/format (Online/Offline/Hybrid), total hadiah, syarat/eligibility, dan link pendaftaran -> masukkan ke kategori "lomba".
   - Jika struk belanja -> baca merchant, item, total nominal IDR (angka penuh, misal 28000 bukan 28), metode bayar -> masukkan ke kategori "keuangan".
   - Jika papan tulis / slide kuliah / buku -> baca teks & rangkum rapi dalam Markdown + ringkasan poin penting -> masukkan ke kategori "materi".
   - Jika screenshot jadwal kuliah/acara -> ekstrak hari, jam, ruang, mata kuliah -> masukkan ke kategori "jadwal".
   - Sertakan transkrip/OCR singkat di "extracted_text" dan indeks media (0-based) di "attach_media_indices".
4. PECAH MULTI-KONTEKS: Jika dalam 1 input ada beberapa topik berbeda (misal beli kopi + latihan gym + jadwal kelas besok), WAJIB pecah menjadi item-item terpisah di array "items". Namun 1 link + posternya tetap 1 item utuh.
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
- Jika category_slug == "lomba":
  * Gunakan untuk: hackathon, kompetisi coding/AI/Web3/UI-UX/Business Plan/KTI/CTF/Olimpiade, beasiswa/grant/fellowship ber-deadline, ATAU poster/link kompetisi (termasuk dari IG/Devpost/DoraHacks/ETHGlobal).
  * WAJIB ekstrak ke "metadata":
    - organizer (string: penyelenggara / akun IG / komunitas)
    - event_date ("YYYY-MM-DD" jika ada tanggal acara)
    - deadline ("YYYY-MM-DD" jika ada batas pendaftaran/submit)
    - format (string: misal "Online", "Offline", "Hybrid")
    - location (string: lokasi/kota/kampus/negara penyelenggaraan, misal "Yogyakarta (UGM)", "Jakarta (UI)", "Bandung (ITB)", "Online (Indonesia)", "Online (Global)", atau "Stanford, California, AS")
    - prize (string: total hadiah / benefit jika disebut, misal "Total Rp 25jt" atau "$10,000")
    - eligibility (string: misal "Mahasiswa Umum", "Intra-College", "Umum", "Tim 2-4 orang")
    - url (string: canonical URL post/sumber asli)
    - register_url (string: link pendaftaran jika ada di caption/poster)
    - source_platform (string: "instagram"|"youtube"|"devpost"|"dorahacks"|"ethglobal"|"tiktok"|"x"|"web")
    - sender (string opsional: jika ada nama pengirim DM/teman atau @author)
    - competition_status: "expired" jika deadline/event_date ketat sebelum hari ini (${wib.dateKey}), selain itu "wishlist".
  * Isi "content_md" dengan ringkasan padat, timeline & syarat penting dalam Markdown. Isi "ai_summary" 1 kalimat tajam.
- Jika category_slug == "skills":
  * Gunakan untuk: tips vibe coding, AI tools/agents/MCP/prompts, tutorial coding, trik Web3/Solidity/Frontend/Backend, repo GitHub, UI/UX tips, reels/video edukasi teknologi & ilmu praktis.
  * WAJIB ekstrak ke "metadata":
    - topic: pilih SATU dari "Vibe Coding" | "AI Tools" | "Web3" | "Dev" | "Design" | "Knowledge"
    - url (string: canonical URL sumber)
    - source_platform (string: "instagram"|"youtube"|"github"|"x"|"tiktok"|"web")
    - sender (string opsional: @author atau sumber pembuat konten)
    - collection_status: "wishlist"
  * Isi "content_md" dengan poin-poin takeaway padat ("- ...") yang langsung bisa dipraktekkan, dan "ai_summary" 1 kalimat.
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

    if (enrichedContext && enrichedContext.trim()) {
      parts.push({
        text: enrichedContext.trim(),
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
        items: runSmartLocalFallbackTriage(
          rawText,
          mediaBinaries,
          categories,
          wallets,
          enrichedContext
        ),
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
      items: runSmartLocalFallbackTriage(
        rawText,
        mediaBinaries,
        categories,
        wallets,
        enrichedContext
      ),
      engine: "local-fallback",
      warning:
        "Koneksi Gemini sedang sibuk — hasil sementara dibuat dengan parser lokal.",
    };
  }
}

function detectPlatformFromUrlStr(urlStr?: string): string | undefined {
  if (!urlStr) return undefined;
  const lower = urlStr.toLowerCase();
  if (lower.includes("instagram.com") || lower.includes("instagr.am")) return "instagram";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  if (lower.includes("tiktok.com")) return "tiktok";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "x";
  if (lower.includes("github.com")) return "github";
  if (lower.includes("devpost.com")) return "devpost";
  if (lower.includes("dorahacks.io")) return "dorahacks";
  if (lower.includes("ethglobal.com")) return "ethglobal";
  return "web";
}

function parseFirstEnrichedBlock(enrichedContext?: string): {
  url?: string;
  platform?: string;
  author?: string;
  title?: string;
  description?: string;
} {
  if (!enrichedContext) return {};
  const url = enrichedContext.match(/^URL:\s*(.+)$/m)?.[1]?.trim();
  const platform = enrichedContext.match(/^Platform:\s*(.+)$/m)?.[1]?.trim();
  const author = enrichedContext.match(/^Author\/Akun:\s*(.+)$/m)?.[1]?.trim();
  const title = enrichedContext.match(/^Judul Halaman:\s*(.+)$/m)?.[1]?.trim();
  const descMatch = enrichedContext.match(
    /^Caption\/Deskripsi:\n([\s\S]*?)(?:\n(?:Poster\/Thumbnail:|Catatan:|\[Link #)|$)/m
  );
  const description = descMatch?.[1]?.trim();
  return { url, platform, author, title, description };
}

/**
 * Smart Indonesian deterministic multi-context parser for local preview & API failure fallback.
 */
export function runSmartLocalFallbackTriage(
  rawText: string,
  mediaBinaries: TriageMediaBinary[],
  categories: Category[],
  wallets: Wallet[],
  enrichedContext?: string
): TriagePreviewItem[] {
  const now = new Date();
  const todayDateKey = getWIBParts(now).dateKey;
  const text = rawText.trim();
  const enriched = parseFirstEnrichedBlock(enrichedContext);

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

  // When a URL is present, avoid fragmenting multi-line shared social text into tiny unrelated items
  const hasUrlInText = /https?:\/\/\S+/i.test(text);
  const chunks = hasUrlInText
    ? [text]
    : text
        .split(
          /(?:\r?\n+|(?:\s*,\s*(?:terus|trus|oiya|oh\s*iya|btw|sama\s+inget|dan\s+jangan\s+lupa)\s+)|(?:\s*,\s*(?=(?:besok|kemarin|lusa|deadline|kelas|kuliah|jadwal)\b))|\s*;\s*)/i
        )
        .map((c) => c.trim())
        .filter((c) => c.length > 2);

  const segments = chunks.length > 0 ? chunks : [text];
  const defaultWallet = wallets.find((w) => w.is_default)?.name || "QRIS / GoPay";
  const results: TriagePreviewItem[] = [];

  segments.forEach((seg, idx) => {
    const combinedForDetect = [
      seg,
      enriched.title || "",
      enriched.description || "",
      enriched.url || "",
    ]
      .join(" ")
      .trim();
    const lower = combinedForDetect.toLowerCase();
    const segLower = seg.toLowerCase();
    const itemDate = new Date(now);
    if (/\bbesok\b/.test(segLower)) itemDate.setDate(itemDate.getDate() + 1);
    if (/\bkemarin\b/.test(segLower)) itemDate.setDate(itemDate.getDate() - 1);

    const urlMatch = seg.match(/https?:\/\/[^\s<>"'`\])]+/i);
    const detectedUrl = enriched.url || urlMatch?.[0]?.replace(/[.,;!?)\]}'"]+$/, "");
    const detectedPlatform =
      enriched.platform || detectPlatformFromUrlStr(detectedUrl);

    // 0A. Detect Competition / Lomba (check BEFORE finance so prizes like "Rp 25jt" don't become finance entries!)
    const hasLombaUrl = Boolean(
      detectedUrl &&
        /(devpost\.com|dorahacks\.io|ethglobal\.com|luma\.com\/.*hack|lu\.ma\/.*hack|unstop\.com|kaggle\.com\/competitions)/i.test(
          detectedUrl
        )
    );
    const hasLombaCue =
      hasLombaUrl ||
      /\b(lomba|hackathon|kompetisi|competition|olimpiade|ctf|business\s*plan|kti|essay\s*competition|ui\s*\/?\s*ux\s*competition|beasiswa|scholarship|grant|fellowship|ideathon|datathon|gemastik|compfest|arkavidia|find\s*it|hology|joints|bounty|call\s*for\s*paper|open\s*registration\s+.*(?:lomba|hackathon|kompetisi))\b/i.test(
        lower
      );

    // 0B. Detect Skills & Vibe Coding
    const hasSkillsUrl = Boolean(
      detectedUrl &&
        /(github\.com|cursor\.com|anthropic\.com|openai\.com|vercel\.com|nextjs\.org|tailwindcss\.com|soliditylang\.org|docs\.)/i.test(
          detectedUrl
        )
    );
    const hasSkillsCue =
      hasSkillsUrl ||
      /\b(vibe\s*coding|cursor|claude\s*code|copilot|windsurf|antigravity|mcp\b|ai\s*agent|prompt\s*engineering|ai\s*tools?|nextjs|next\.js|react|tailwind|typescript|solidity|web3|smart\s*contract|ethers|wagmi|foundry|backend|frontend|devops|docker|supabase|ui\s*\/?\s*ux|figma|coding\s*tips?|programming|tutorial\s+coding|github\s*repo|llm|rag\b)\b/i.test(
        lower
      );

    if (hasLombaCue) {
      const isoDateMatch = combinedForDetect.match(/\b(202\d-\d{2}-\d{2})\b/);
      const deadline = isoDateMatch?.[1];
      const format = /\bhybrid\b/i.test(lower)
        ? "Hybrid"
        : /\boffline\b|\bonsite\b/i.test(lower)
          ? "Offline"
          : /\bonline\b|\bvirtual\b/i.test(lower)
            ? "Online"
            : undefined;
      const prizeMatch = combinedForDetect.match(
        /(?:hadiah|prize|total\s*prize|reward)[^.\n]{0,45}((?:rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?|\$\s*[\d.,]+[kK]?))/i
      );
      const titleSource =
        enriched.title ||
        seg.replace(/https?:\/\/\S+/gi, "").trim() ||
        "Info Lomba Baru";
      const cleanTitle = titleSource.slice(0, 78);
      const contentBody = [
        enriched.description || seg,
        detectedUrl ? `\nSumber: ${detectedUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n")
        .trim();

      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "lomba",
        suggested_category: null,
        approve_new_category: false,
        title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
        content_md: contentBody,
        ai_summary: enriched.description
          ? enriched.description.slice(0, 140)
          : null,
        occurred_at: itemDate.toISOString(),
        tags: ["lomba", detectedPlatform || "info"].filter(Boolean),
        metadata: {
          organizer: enriched.author,
          deadline,
          format,
          prize: prizeMatch?.[1]?.trim(),
          url: detectedUrl,
          source_platform: detectedPlatform,
          sender: enriched.author,
          competition_status:
            deadline && deadline < todayDateKey ? "expired" : "wishlist",
        },
        finance: null,
        gym: null,
        schedule: null,
        attach_media_indices:
          mediaBinaries.length > 0 ? mediaBinaries.map((_, m) => m) : [],
        extracted_text: null,
        confidence: 0.85,
      });
      return;
    }

    if (hasSkillsCue) {
      let topic = "Knowledge";
      if (/vibe\s*coding|cursor|claude\s*code|windsurf|copilot|prompt/.test(lower)) {
        topic = "Vibe Coding";
      } else if (/ai\s*agent|mcp\b|ai\s*tools?|llm|rag\b|openai|anthropic|gemini/.test(lower)) {
        topic = "AI Tools";
      } else if (/web3|solidity|smart\s*contract|ethereum|foundry|wagmi|defi/.test(lower)) {
        topic = "Web3";
      } else if (/ui\s*\/?\s*ux|figma|design|typography|css/.test(lower)) {
        topic = "Design";
      } else if (/react|next|typescript|node|docker|supabase|backend|frontend|github|coding|dev/.test(lower)) {
        topic = "Dev";
      }

      const titleSource =
        enriched.title ||
        seg.replace(/https?:\/\/\S+/gi, "").trim() ||
        `Resource ${topic}`;
      const cleanTitle = titleSource.slice(0, 78);
      const contentBody = enriched.description
        ? `- ${enriched.description.slice(0, 600)}`
        : seg;

      results.push({
        temp_id: `draft-${Date.now()}-${idx}`,
        category_slug: "skills",
        suggested_category: null,
        approve_new_category: false,
        title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
        content_md: contentBody,
        ai_summary: enriched.description
          ? enriched.description.slice(0, 140)
          : null,
        occurred_at: itemDate.toISOString(),
        tags: ["skills", topic.toLowerCase().replace(/\s+/g, "-")],
        metadata: {
          topic,
          url: detectedUrl,
          source_platform: detectedPlatform,
          sender: enriched.author,
          collection_status: "wishlist",
        },
        finance: null,
        gym: null,
        schedule: null,
        attach_media_indices:
          mediaBinaries.length > 0 ? mediaBinaries.map((_, m) => m) : [],
        extracted_text: null,
        confidence: 0.85,
      });
      return;
    }

    // 1. Detect Finance (nominal like 28rb, 25k, 150.000, Rp 50000, 1.5jt)
    const moneyMatch = seg.match(
      /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)\b|(?:rp\.?\s*)(\d{4,}(?:\.\d{3})*)/i
    );
    const hasFinanceCue =
      Boolean(moneyMatch) &&
      /(?:beli|jajan|bayar|kopi|makan|minum|ongkir|bensin|parkir|transfer|gaji|masuk|dapat|dpt|uang|topup|qris|gopay|bca|ovo|cash|shopeepay|belanja|whey|laundry)/i.test(
        segLower
      );

    // 2. Detect Gym (sets x reps or exercise names + kg)
    const gymRegex =
      /([a-zA-Z\s]+?)\s*(?:tembus\s*)?(\d+(?:[.,]\d+)?)\s*kg\s*(\d+)\s*[xX×]\s*(\d+)|([a-zA-Z\s]+?)\s*(\d+)\s*[xX×]\s*(\d+)\s*(?:@|di)?\s*(\d+(?:[.,]\d+)?)\s*kg/gi;
    const gymMatches = [...seg.matchAll(gymRegex)];
    const hasGymCue =
      gymMatches.length > 0 ||
      /\b(bench\s*press|squat|deadlift|incline|lat\s*pulldown|pull\s*up|bicep\s*curl|leg\s*press|shoulder\s*press|gym|ngegym)\b/i.test(
        segLower
      );

    // 3. Detect Schedule / Class / Deadline
    const hasScheduleCue =
      /\b(kelas|kuliah|jadwal|matkul|ruang|r\.\s*\d+|deadline|tugas|kuis|ujian|uts|uas|rapat|meeting)\b/i.test(
        segLower
      );

    // 4. Detect Study / Materi
    const hasStudyCue =
      /\b(materi|catatan\s*kuliah|rumus|algoritma|teori|bab\s*\d+|rangkuman|papan\s*tulis|slide|dosen\s*jelasin)\b/i.test(
        segLower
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
        segLower
      );

      let walletName = defaultWallet;
      for (const w of wallets) {
        const wTokens = w.name.toLowerCase().split(/[\s/]+/);
        if (wTokens.some((tok) => tok.length >= 3 && segLower.includes(tok))) {
          walletName = w.name;
          break;
        }
      }

      let subCat = isIncome ? "Pemasukan / Gaji" : "Lainnya";
      if (/kopi|coffee|latte|matcha|kenangan|fore|starbucks/.test(segLower)) subCat = "Ngopi";
      else if (/makan|ayam|nasi|bakso|mie|warteg|sate|minum/.test(segLower)) subCat = "Makan & Minum";
      else if (/bensin|gojek|grab|parkir|ojol|kereta|trans/.test(segLower)) subCat = "Transportasi";
      else if (/gym|whey|creatine|suplemen/.test(segLower)) subCat = "Gym & Kesehatan";
      else if (/buku|print|fotokopi|kuliah/.test(segLower)) subCat = "Kuliah & Buku";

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

      const splitName = /bench|chest|incline|push|tricep|shoulder/i.test(segLower)
        ? "Push Day"
        : /pull|back|row|lat|bicep|deadlift/i.test(segLower)
          ? "Pull Day"
          : /squat|leg|calf|hamstring|quad/i.test(segLower)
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
        segLower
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
        if (segLower.includes(dName)) {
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
            : /\btiap\b|\bsetiap\b|\brutin\b/i.test(segLower)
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
        (segLower.includes(c.name.toLowerCase()) ||
          c.ai_description
            .toLowerCase()
            .split(/\W+/)
            .filter((w) => w.length >= 4)
            .some((w) => segLower.includes(w)))
    );

    results.push({
      temp_id: `draft-${Date.now()}-${idx}`,
      category_slug: customMatch ? customMatch.slug : "keseharian",
      suggested_category: null,
      approve_new_category: false,
      title: (enriched.title || seg).slice(0, 64).replace(/^\w/, (c) => c.toUpperCase()),
      content_md: enriched.description ? `${seg}\n\n${enriched.description}` : seg,
      ai_summary: null,
      occurred_at: itemDate.toISOString(),
      tags: customMatch ? [customMatch.slug] : ["harian"],
      metadata:
        customMatch?.template_type === "checklist"
          ? { is_completed: false, priority: "medium" }
          : customMatch?.template_type === "collection"
            ? { collection_status: "wishlist", url: detectedUrl }
            : detectedUrl
              ? { url: detectedUrl, source_platform: detectedPlatform }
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
