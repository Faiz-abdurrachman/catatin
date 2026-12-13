import { GoogleGenAI } from "@google/genai";
import { DAY_NAMES_ID } from "../constants";
import type { AskReference, CatatinEntry, Category } from "../types";
import { formatIDR, getWIBParts, normalizeExerciseName } from "../utils";

export interface AskContextData {
  categories: Category[];
  entries: CatatinEntry[];
}

export interface AskAnswerResult {
  answer: string;
  references: AskReference[];
  metrics: { label: string; value: string }[];
  engine: "gemini" | "local-analytics";
}

/**
 * Computes 100% mathematically accurate aggregates from real entries (NEVER vault_items)
 * so LLM answers never hallucinate rupiah totals, gym PRs, or class schedules.
 */
function buildAccurateContextPacket(question: string, data: AskContextData) {
  const q = question.toLowerCase();
  const wib = getWIBParts(new Date());
  const catMap = new Map(data.categories.map((c) => [c.id, c]));

  const financeEntries = data.entries.filter((e) => e.finance);
  const gymEntries = data.entries.filter((e) => e.gym);
  const scheduleEntries = data.entries.filter((e) => e.schedule);

  // Current month finance summary
  const thisMonthFinance = financeEntries.filter((e) => {
    const p = getWIBParts(e.occurred_at);
    return p.year === wib.year && p.month === wib.month;
  });
  const totalExpenseMonth = thisMonthFinance
    .filter((e) => e.finance?.tx_type === "expense")
    .reduce((sum, e) => sum + (e.finance?.amount_idr || 0), 0);
  const totalIncomeMonth = thisMonthFinance
    .filter((e) => e.finance?.tx_type === "income")
    .reduce((sum, e) => sum + (e.finance?.amount_idr || 0), 0);

  // Keyword-filtered finance (e.g. "kopi", "makan", "bensin")
  const tokens = q
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        ![
          "bulan",
          "ini",
          "berapa",
          "habis",
          "buat",
          "untuk",
          "terakhir",
          "kali",
          "catatan",
          "materi",
          "jadwal",
          "besok",
          "hari",
          "minggu",
          "lalu",
          "yang",
          "apa",
          "aja",
          "berapa",
          "rangkum",
          "cari",
          "total",
          "pengeluaran",
          "pemasukan",
        ].includes(t)
    );

  const keywordFinance =
    tokens.length > 0
      ? thisMonthFinance.filter((e) => {
          const blob = `${e.title} ${e.content_md} ${e.finance?.sub_category || ""} ${e.finance?.merchant || ""} ${e.finance?.wallet_name || ""}`.toLowerCase();
          return tokens.some((t) => blob.includes(t));
        })
      : [];
  const keywordFinanceSum = keywordFinance
    .filter((e) => e.finance?.tx_type === "expense")
    .reduce((s, e) => s + (e.finance?.amount_idr || 0), 0);

  // Gym PR map per exercise
  const gymRecords = new Map<
    string,
    {
      name: string;
      maxWeight: number;
      best1RM: number;
      lastWeight: number;
      lastSetsReps: string;
      lastDate: string;
    }
  >();

  const sortedGym = [...gymEntries].sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
  );

  for (const entry of sortedGym) {
    for (const ex of entry.gym?.exercises || []) {
      const key = ex.normalized_name || normalizeExerciseName(ex.exercise_name);
      const prev = gymRecords.get(key);
      if (!prev) {
        gymRecords.set(key, {
          name: ex.exercise_name,
          maxWeight: ex.weight_kg,
          best1RM: ex.estimated_1rm,
          lastWeight: ex.weight_kg,
          lastSetsReps: `${ex.sets}x${ex.reps}`,
          lastDate: getWIBParts(entry.occurred_at).dateKey,
        });
      } else {
        if (ex.weight_kg > prev.maxWeight) prev.maxWeight = ex.weight_kg;
        if (ex.estimated_1rm > prev.best1RM) prev.best1RM = ex.estimated_1rm;
      }
    }
  }

  // Relevant entries scored by keyword match + domain relevance
  const scoredEntries = data.entries
    .map((e) => {
      const cat = catMap.get(e.category_id);
      const mediaText = e.media.map((m) => m.extracted_text || "").join(" ");
      const exText = (e.gym?.exercises || [])
        .map((x) => `${x.exercise_name} ${x.weight_kg}kg`)
        .join(" ");
      const blob = `${e.title} ${e.content_md} ${e.ai_summary || ""} ${cat?.name || ""} ${e.tags.join(" ")} ${e.finance?.merchant || ""} ${e.finance?.sub_category || ""} ${exText} ${e.schedule?.location || ""} ${String(e.metadata.subject || "")} ${mediaText}`.toLowerCase();

      let score = 0;
      for (const t of tokens) {
        if (blob.includes(t)) score += 3;
      }
      if (/uang|pengeluaran|pemasukan|kopi|makan|beli|biaya|dompet|budget|habis/.test(q) && e.finance) {
        score += 2;
      }
      if (/gym|bench|squat|deadlift|latihan|beban|pr\b|rekor|angkat/.test(q) && e.gym) {
        score += 2;
      }
      if (/jadwal|kelas|kuliah|besok|deadline|tugas|ruang|ujian/.test(q) && e.schedule) {
        score += 2;
      }
      if (/materi|rangkum|belajar|kuliah|catatan|algoritma|kalkulus/.test(q) && cat?.slug === "materi") {
        score += 2;
      }
      return { entry: e, cat, score };
    })
    .filter((x) => x.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.entry.occurred_at).getTime() - new Date(a.entry.occurred_at).getTime()
    )
    .slice(0, 14);

  const references: AskReference[] = scoredEntries.slice(0, 6).map(({ entry, cat }) => ({
    entry_id: entry.id,
    category_slug: cat?.slug || "keseharian",
    category_name: cat?.name || "Catatan",
    title: entry.title,
    occurred_at: entry.occurred_at,
    snippet: (entry.ai_summary || entry.content_md || entry.title).slice(0, 140),
  }));

  const metrics: { label: string; value: string }[] = [];
  if (/uang|pengeluaran|pemasukan|habis|biaya|kopi|makan|jajan|saldo/.test(q)) {
    if (keywordFinance.length > 0) {
      metrics.push({
        label: `Pengeluaran cocok (${keywordFinance.length}x bulan ini)`,
        value: formatIDR(keywordFinanceSum),
      });
    }
    metrics.push({
      label: "Total Pengeluaran Bulan Ini",
      value: formatIDR(totalExpenseMonth),
    });
    metrics.push({
      label: "Total Pemasukan Bulan Ini",
      value: formatIDR(totalIncomeMonth),
    });
  }

  if (/gym|bench|squat|deadlift|latihan|beban|pr\b|rekor/.test(q)) {
    for (const [norm, rec] of gymRecords.entries()) {
      if (tokens.length === 0 || tokens.some((t) => norm.includes(t))) {
        metrics.push({
          label: `${rec.name} (PR / Terakhir)`,
          value: `${rec.maxWeight} kg / ${rec.lastWeight} kg (${rec.lastSetsReps})`,
        });
        if (metrics.length >= 3) break;
      }
    }
  }

  return {
    wib,
    totalExpenseMonth,
    totalIncomeMonth,
    keywordFinance,
    keywordFinanceSum,
    gymRecords: [...gymRecords.values()],
    scheduleEntries,
    scoredEntries,
    references,
    metrics,
  };
}

export async function runAskCatatin(
  question: string,
  data: AskContextData
): Promise<AskAnswerResult> {
  const packet = buildAccurateContextPacket(question, data);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === "your-gemini-api-key") {
    return buildLocalFallbackAnswer(question, packet);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    const contextSummary = {
      waktu_sekarang_wib: `${packet.wib.dateKey} (${DAY_NAMES_ID[packet.wib.dayOfWeek]}) ${packet.wib.hour}:${packet.wib.minute}`,
      ringkasan_keuangan_bulan_ini: {
        total_pengeluaran_idr: packet.totalExpenseMonth,
        total_pemasukan_idr: packet.totalIncomeMonth,
        net_idr: packet.totalIncomeMonth - packet.totalExpenseMonth,
        cocok_kata_kunci: {
          jumlah_transaksi: packet.keywordFinance.length,
          total_pengeluaran_idr: packet.keywordFinanceSum,
          daftar: packet.keywordFinance.map((e) => ({
            tanggal: getWIBParts(e.occurred_at).dateKey,
            title: e.title,
            amount_idr: e.finance?.amount_idr,
            wallet: e.finance?.wallet_name,
          })),
        },
      },
      rekor_gym: packet.gymRecords.slice(0, 15),
      jadwal_dan_deadline: packet.scheduleEntries.slice(0, 15).map((e) => ({
        title: e.title,
        kind: e.schedule?.schedule_kind,
        hari:
          typeof e.schedule?.day_of_week === "number"
            ? DAY_NAMES_ID[e.schedule.day_of_week]
            : null,
        jam: e.schedule?.start_time,
        due_at: e.schedule?.due_at,
        lokasi: e.schedule?.location,
        selesai: e.schedule?.is_completed,
      })),
      catatan_relevan: packet.scoredEntries.map(({ entry, cat }) => ({
        kategori: cat?.name,
        tanggal: getWIBParts(entry.occurred_at).dateKey,
        judul: entry.title,
        isi: entry.content_md.slice(0, 600),
        ringkasan: entry.ai_summary,
        finance: entry.finance,
        gym: entry.gym,
      })),
    };

    const response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `DATA CATATAN PRIBADI FAIZ (AKURAT DARI DATABASE — BUKAN BRANKAS PASSWORD):\n${JSON.stringify(contextSummary, null, 2)}\n\nPERTANYAAN FAIZ:\n"${question}"`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: `Kamu adalah "Tanya Catatin", asisten memori pribadi Faiz.
Aturan:
1. Jawab dalam bahasa Indonesia yang ringkas, jelas, natural, dan langsung ke intinya (boleh pakai bullet point & bold untuk angka).
2. HANYA gunakan fakta & angka dari DATA CATATAN di atas — JANGAN mengarang transaksi, beban gym, atau jadwal yang tidak ada.
3. Jika data tidak ditemukan, bilang jujur bahwa belum ada catatan soal itu dan sarankan Faiz mencatatnya lewat Brain Dump.
4. Jika Faiz menanyakan password/PIN, ingatkan bahwa Brankas Password terenkripsi lokal & terisolasi sehingga AI tidak bisa mengaksesnya (buka langsung tab Brankas).`,
        temperature: 0.25,
      },
    });

    return {
      answer:
        response.text?.trim() ||
        "Maaf, belum bisa menyusun jawaban dari catatan saat ini.",
      references: packet.references,
      metrics: packet.metrics,
      engine: "gemini",
    };
  } catch (err) {
    console.error("[Ask Catatin Error]", err);
    return buildLocalFallbackAnswer(question, packet);
  }
}

function buildLocalFallbackAnswer(
  question: string,
  packet: ReturnType<typeof buildAccurateContextPacket>
): AskAnswerResult {
  const q = question.toLowerCase();

  if (/\b(password|pass|pin|brankas|vault|sandi)\b/.test(q)) {
    return {
      answer:
        "Demi keamanan zero-knowledge, **Tanya Catatin (AI) tidak memiliki akses ke Brankas Password**. Buka langsung tab **Brankas** dan masukkan Master PIN kamu.",
      references: [],
      metrics: [],
      engine: "local-analytics",
    };
  }

  const lines: string[] = [];

  if (/uang|pengeluaran|pemasukan|habis|kopi|makan|jajan|biaya/.test(q)) {
    if (packet.keywordFinance.length > 0) {
      lines.push(
        `Bulan ini tercatat **${packet.keywordFinance.length} transaksi** yang cocok dengan total pengeluaran **${formatIDR(packet.keywordFinanceSum)}**.`
      );
    }
    lines.push(
      `Ringkasan bulan ini: Pengeluaran **${formatIDR(packet.totalExpenseMonth)}**, Pemasukan **${formatIDR(packet.totalIncomeMonth)}**, Net **${formatIDR(packet.totalIncomeMonth - packet.totalExpenseMonth)}**.`
    );
  } else if (/gym|bench|squat|deadlift|latihan|beban|pr\b|rekor/.test(q)) {
    if (packet.gymRecords.length > 0) {
      lines.push("Rekor & catatan latihan terakhir yang ditemukan:");
      packet.gymRecords.slice(0, 4).forEach((r) => {
        lines.push(
          `- **${r.name}**: PR **${r.maxWeight} kg** · terakhir **${r.lastWeight} kg (${r.lastSetsReps})** pada ${r.lastDate}`
        );
      });
    } else {
      lines.push("Belum ada log gym yang cocok di catatan kamu.");
    }
  } else if (/jadwal|kelas|kuliah|besok|deadline|tugas/.test(q)) {
    const targetDay = /\bbesok\b/.test(q)
      ? (packet.wib.dayOfWeek + 1) % 7
      : packet.wib.dayOfWeek;
    const classes = packet.scheduleEntries.filter(
      (e) =>
        e.schedule?.schedule_kind === "recurring_class" &&
        e.schedule.day_of_week === targetDay
    );
    const deadlines = packet.scheduleEntries.filter(
      (e) => e.schedule?.schedule_kind === "deadline" && !e.schedule.is_completed
    );
    lines.push(
      `Jadwal kelas hari **${DAY_NAMES_ID[targetDay]}**: ${classes.length === 0 ? "tidak ada kelas rutin tercatat." : ""}`
    );
    classes.forEach((c) => {
      lines.push(
        `- **${c.title}** (${c.schedule?.start_time || "-"} · ${c.schedule?.location || "Lokasi belum diisi"})`
      );
    });
    if (deadlines.length > 0) {
      lines.push("\nDeadline tugas aktif:");
      deadlines.slice(0, 4).forEach((d) => {
        lines.push(`- **${d.title}**`);
      });
    }
  } else if (packet.scoredEntries.length > 0) {
    lines.push(
      `Ditemukan **${packet.scoredEntries.length} catatan relevan** di arsip kamu:`
    );
    packet.scoredEntries.slice(0, 4).forEach(({ entry, cat }) => {
      lines.push(
        `- **[${cat?.name || "Catatan"}] ${entry.title}** — ${(entry.ai_summary || entry.content_md).slice(0, 120)}`
      );
    });
  } else {
    lines.push(
      "Belum ketemu catatan yang cocok dengan pertanyaanmu. Coba kata kunci lebih spesifik atau catat dulu lewat Brain Dump!"
    );
  }

  return {
    answer: lines.join("\n"),
    references: packet.references,
    metrics: packet.metrics,
    engine: "local-analytics",
  };
}
