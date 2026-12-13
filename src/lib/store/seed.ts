import { CORE_CATEGORIES, DEFAULT_WALLETS } from "../constants";
import type { CaptureBatch, CatatinEntry, Category, Wallet } from "../types";
import { calculateEstimated1RM, getWIBParts, normalizeExerciseName } from "../utils";

export function buildLocalPreviewSeed(): {
  categories: Category[];
  wallets: Wallet[];
  entries: CatatinEntry[];
  pendingBatches: CaptureBatch[];
} {
  const now = new Date();
  const todayWib = getWIBParts(now);

  const daysAgo = (d: number, hour = 10) => {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - d);
    dt.setHours(hour, 15, 0, 0);
    return dt.toISOString();
  };

  const daysAhead = (d: number, hour = 23) => {
    const dt = new Date(now);
    dt.setDate(dt.getDate() + d);
    dt.setHours(hour, 59, 0, 0);
    return dt.toISOString();
  };

  const categories: Category[] = [
    ...CORE_CATEGORIES.map((c, idx) => ({
      ...c,
      id: `cat-core-${idx + 1}`,
    })),
    {
      id: "cat-custom-1",
      slug: "ide-project",
      name: "Ide & Project",
      icon: "Lightbulb",
      color: "teal",
      template_type: "checklist",
      ai_description:
        "Daftar ide aplikasi, side project, fitur yang mau dibangun, atau checklist tugas coding pribadi.",
      is_system: false,
      sort_order: 6,
    },
    {
      id: "cat-custom-2",
      slug: "servis-motor",
      name: "Motor",
      icon: "Car",
      color: "rose",
      template_type: "tracker",
      ai_description:
        "Catat kilometer motor, ganti oli, servis rutin, isi bensin, dan biaya perawatan kendaraan.",
      is_system: false,
      sort_order: 7,
    },
  ];

  const wallets: Wallet[] = DEFAULT_WALLETS.map((w, i) => ({
    ...w,
    id: `wallet-${i + 1}`,
  }));

  const entries: CatatinEntry[] = [
    // Finance entries
    {
      id: "ent-fin-1",
      category_id: "cat-core-2",
      title: "Kopi Kenangan Mantan (Reg)",
      content_md: "Beli kopi sebelum mulai ngerjain tugas praktikum di kampus.",
      ai_summary: "Pengeluaran ngopi Rp 28.000 via QRIS / GoPay",
      metadata: {},
      tags: ["ngopi", "kampus"],
      occurred_at: daysAgo(0, 9),
      created_at: daysAgo(0, 9),
      media: [],
      finance: {
        tx_type: "expense",
        amount_idr: 28000,
        wallet_id: "wallet-1",
        wallet_name: "QRIS / GoPay",
        sub_category: "Ngopi",
        merchant: "Kopi Kenangan",
      },
    },
    {
      id: "ent-fin-2",
      category_id: "cat-core-2",
      title: "Makan Siang Ayam Geprek + Es Teh",
      content_md: "Warteg depan gerbang belakang.",
      metadata: {},
      tags: ["makan"],
      occurred_at: daysAgo(1, 13),
      created_at: daysAgo(1, 13),
      media: [],
      finance: {
        tx_type: "expense",
        amount_idr: 25000,
        wallet_id: "wallet-3",
        wallet_name: "Cash",
        sub_category: "Makan & Minum",
        merchant: "Ayam Geprek Mas Budi",
      },
    },
    {
      id: "ent-fin-3",
      category_id: "cat-core-2",
      title: "Beli Whey Protein 2lbs",
      content_md: "Restock suplemen bulanan.",
      metadata: {},
      tags: ["gym", "suplemen"],
      occurred_at: daysAgo(3, 19),
      created_at: daysAgo(3, 19),
      media: [],
      finance: {
        tx_type: "expense",
        amount_idr: 365000,
        wallet_id: "wallet-2",
        wallet_name: "BCA / Bank",
        sub_category: "Gym & Kesehatan",
        merchant: "Tokopedia",
      },
    },
    {
      id: "ent-fin-4",
      category_id: "cat-core-2",
      title: "Fee Freelance Landing Page",
      content_md: "Pelunasan proyek landing page klien.",
      metadata: {},
      tags: ["freelance", "income"],
      occurred_at: daysAgo(4, 15),
      created_at: daysAgo(4, 15),
      media: [],
      finance: {
        tx_type: "income",
        amount_idr: 1500000,
        wallet_id: "wallet-2",
        wallet_name: "BCA / Bank",
        sub_category: "Pemasukan / Gaji",
        merchant: "Transfer BCA",
      },
    },

    // Gym entries (with PR progression!)
    {
      id: "ent-gym-1",
      category_id: "cat-core-3",
      title: "Push Day — Bench Press & Incline DB",
      content_md: "Sesi sore kerasa kuat banget, bahu aman, berhasil pecah PR di Bench Press 65kg.",
      ai_summary: "3 gerakan · Total volume 3.440 kg · 1 PR baru",
      metadata: {},
      tags: ["push", "pr"],
      occurred_at: daysAgo(1, 17),
      created_at: daysAgo(1, 17),
      media: [],
      gym: {
        split_name: "Push Day",
        total_volume: 3440,
        exercises: [
          {
            id: "ex-1",
            exercise_name: "Bench Press",
            normalized_name: normalizeExerciseName("Bench Press"),
            sets: 3,
            reps: 8,
            weight_kg: 65,
            estimated_1rm: calculateEstimated1RM(65, 8),
            is_pr: true,
            notes: "Clean reps, spotter standby di set terakhir",
          },
          {
            id: "ex-2",
            exercise_name: "Incline Dumbbell Press",
            normalized_name: normalizeExerciseName("Incline Dumbbell Press"),
            sets: 3,
            reps: 10,
            weight_kg: 22,
            estimated_1rm: calculateEstimated1RM(22, 10),
            is_pr: false,
            notes: "Per tangan",
          },
          {
            id: "ex-3",
            exercise_name: "Cable Tricep Pushdown",
            normalized_name: normalizeExerciseName("Cable Tricep Pushdown"),
            sets: 4,
            reps: 12,
            weight_kg: 25,
            estimated_1rm: calculateEstimated1RM(25, 12),
            is_pr: false,
          },
        ],
      },
    },
    {
      id: "ent-gym-2",
      category_id: "cat-core-3",
      title: "Push Day — Minggu Lalu",
      content_md: "Latihan rutin chest & tricep.",
      metadata: {},
      tags: ["push"],
      occurred_at: daysAgo(8, 17),
      created_at: daysAgo(8, 17),
      media: [],
      gym: {
        split_name: "Push Day",
        total_volume: 2880,
        exercises: [
          {
            id: "ex-4",
            exercise_name: "Bench Press",
            normalized_name: normalizeExerciseName("Bench Press"),
            sets: 3,
            reps: 8,
            weight_kg: 60,
            estimated_1rm: calculateEstimated1RM(60, 8),
            is_pr: false,
          },
          {
            id: "ex-5",
            exercise_name: "Incline Dumbbell Press",
            normalized_name: normalizeExerciseName("Incline Dumbbell Press"),
            sets: 3,
            reps: 10,
            weight_kg: 20,
            estimated_1rm: calculateEstimated1RM(20, 10),
            is_pr: false,
          },
        ],
      },
    },

    // Schedule entries (Recurring classes + Upcoming Deadline)
    {
      id: "ent-sch-1",
      category_id: "cat-core-4",
      title: "Struktur Data & Algoritma",
      content_md: "Bawa laptop untuk sesi live coding tree & graph.",
      metadata: {},
      tags: ["kuliah"],
      occurred_at: daysAgo(0, 8),
      created_at: daysAgo(10, 8),
      media: [],
      schedule: {
        schedule_kind: "recurring_class",
        day_of_week: todayWib.dayOfWeek,
        start_time: "08:00",
        end_time: "10:30",
        location: "Ruang 302 · Gedung B",
        instructor: "Pak Hendra",
        is_completed: false,
      },
    },
    {
      id: "ent-sch-2",
      category_id: "cat-core-4",
      title: "Basis Data Lanjut",
      content_md: "Materi indexing & query optimization PostgreSQL.",
      metadata: {},
      tags: ["kuliah"],
      occurred_at: daysAgo(0, 13),
      created_at: daysAgo(10, 8),
      media: [],
      schedule: {
        schedule_kind: "recurring_class",
        day_of_week: (todayWib.dayOfWeek + 1) % 7,
        start_time: "13:00",
        end_time: "15:00",
        location: "Lab Komputer 2",
        instructor: "Bu Rina",
        is_completed: false,
      },
    },
    {
      id: "ent-sch-3",
      category_id: "cat-core-4",
      title: "Deadline Laporan Praktikum Basis Data",
      content_md: "Upload PDF + skema ERD ke portal LMS sebelum jam 23:59.",
      metadata: {},
      tags: ["deadline", "praktikum"],
      occurred_at: daysAhead(2, 23),
      created_at: daysAgo(1, 10),
      media: [],
      schedule: {
        schedule_kind: "deadline",
        day_of_week: null,
        start_time: "23:59",
        end_time: null,
        due_at: daysAhead(2, 23),
        location: "Portal LMS",
        instructor: "",
        is_completed: false,
      },
    },

    // Study / Materi entries
    {
      id: "ent-stu-1",
      category_id: "cat-core-5",
      title: "Kompleksitas Sorting & Hash Table",
      content_md: `## Poin Inti Kuliah\n\n- **Merge Sort** selalu \`O(n log n)\` di best/average/worst case, cocok buat linked list & data besar yang butuh *stable sort*.\n- **Quick Sort** rata-rata \`O(n log n)\` dan *in-place*, tapi worst case \`O(n^2)\` kalau pivot buruk.\n- **Hash Table** lookup rata-rata \`O(1)\`; tangani kolisi dengan *Separate Chaining* atau *Open Addressing*.\n\n> Catatan dosen: bakal keluar di kuis minggu depan soal analisis worst-case pivot!`,
      ai_summary:
        "Ringkasan kompleksitas Merge Sort O(n log n), Quick Sort, dan strategi penanganan kolisi Hash Table.",
      metadata: { subject: "Struktur Data & Algoritma" },
      tags: ["sorting", "kuis"],
      occurred_at: daysAgo(2, 10),
      created_at: daysAgo(2, 10),
      media: [],
    },

    // Journal / Keseharian
    {
      id: "ent-jrn-1",
      category_id: "cat-core-1",
      title: "Refleksi Pagi — Mulai Satuin Semua Catatan",
      content_md:
        "Capek catatan mencar di WA, Notes HP, sama Notion. Mulai hari ini semua dump langsung lempar ke Catatin biar rapi otomatis.",
      metadata: { mood: "fokus" },
      tags: ["refleksi", "produktivitas"],
      occurred_at: daysAgo(0, 7),
      created_at: daysAgo(0, 7),
      media: [],
    },

    // Custom Checklist & Tracker entries
    {
      id: "ent-cus-1",
      category_id: "cat-custom-1",
      title: "Pasang Bot Telegram Catatin ke Vercel",
      content_md: "Bikin bot di @BotFather lalu aktivasi webhook langsung dari halaman Pengaturan.",
      metadata: { is_completed: false, priority: "high" },
      tags: ["catatin"],
      occurred_at: daysAgo(0, 11),
      created_at: daysAgo(0, 11),
      media: [],
    },
    {
      id: "ent-cus-2",
      category_id: "cat-custom-2",
      title: "Ganti Oli Mesin + Cek Rem",
      content_md: "Oli MPX2, jadwal ganti lagi tiap 2.000 km.",
      metadata: { numeric_value: 18450, unit: "km" },
      tags: ["oli", "servis"],
      occurred_at: daysAgo(5, 16),
      created_at: daysAgo(5, 16),
      media: [],
    },
  ];

  return {
    categories,
    wallets,
    entries,
    pendingBatches: [],
  };
}
