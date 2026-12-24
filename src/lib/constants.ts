import type { Category, CategoryColor, CustomTemplateType, Wallet } from "./types";

export const CORE_CATEGORIES: Omit<Category, "id" | "user_id">[] = [
  {
    slug: "keseharian",
    name: "Keseharian",
    icon: "Sun",
    color: "sky",
    template_type: "core_journal",
    ai_description:
      "Catatan harian, jurnal, refleksi, pikiran random, pengingat ringan, mood, cerita aktivitas sehari-hari, atau tangkapan umum yang tidak masuk kategori lain.",
    is_system: true,
    sort_order: 1,
  },
  {
    slug: "keuangan",
    name: "Keuangan",
    icon: "Wallet",
    color: "emerald",
    template_type: "core_finance",
    ai_description:
      "Semua catatan pengeluaran, pemasukan, jajan, beli makan/kopi, bayar tagihan, transfer, gaji, uang saku, foto struk belanja, atau transaksi dompet/QRIS/bank.",
    is_system: true,
    sort_order: 2,
  },
  {
    slug: "gym",
    name: "Gym",
    icon: "Dumbbell",
    color: "orange",
    template_type: "core_gym",
    ai_description:
      "Log latihan fisik/gym/olahraga: nama gerakan (bench press, squat, deadlift, pull up, dll), jumlah set, reps, beban kg, split latihan (Push/Pull/Legs/Upper/Lower), dan PR.",
    is_system: true,
    sort_order: 3,
  },
  {
    slug: "jadwal",
    name: "Jadwal",
    icon: "CalendarDays",
    color: "indigo",
    template_type: "core_schedule",
    ai_description:
      "Jadwal pelajaran/kuliah mingguan, perubahan ruang kelas, jadwal rapat/acara, kuis, ujian, serta tugas dan deadline dengan tanggal atau hari tertentu.",
    is_system: true,
    sort_order: 4,
  },
  {
    slug: "materi",
    name: "Materi",
    icon: "BookOpen",
    color: "violet",
    template_type: "core_study",
    ai_description:
      "Materi pelajaran, catatan kuliah, rangkuman buku/video belajar, foto papan tulis/slide dosen, rekaman penjelasan materi, konsep teknis, dan rumus.",
    is_system: true,
    sort_order: 5,
  },
  {
    slug: "lomba",
    name: "Lomba",
    icon: "Trophy",
    color: "amber",
    template_type: "collection",
    ai_description:
      "Info lomba, hackathon, kompetisi coding/AI/Web3/UI-UX/Business Plan/KTI/CTF/Olimpiade, beasiswa/grant/fellowship ber-deadline, serta poster atau link pendaftaran kompetisi.",
    is_system: true,
    sort_order: 6,
  },
  {
    slug: "skills",
    name: "Skills & Vibe Coding",
    icon: "Code2",
    color: "teal",
    template_type: "collection",
    ai_description:
      "Tips vibe coding, AI tools/agents/MCP/prompts, tutorial pemrograman, trik Web3/Solidity/Frontend/Backend, repo GitHub, UI/UX tips, dan ilmu teknis.",
    is_system: true,
    sort_order: 7,
  },
];

export const DEFAULT_WALLETS: Omit<Wallet, "id" | "user_id">[] = [
  { name: "QRIS / GoPay", wallet_type: "ewallet", is_default: true },
  { name: "BCA / Bank", wallet_type: "bank", is_default: false },
  { name: "Cash", wallet_type: "cash", is_default: false },
  { name: "ShopeePay / OVO", wallet_type: "ewallet", is_default: false },
];

export const CUSTOM_TEMPLATES: {
  id: CustomTemplateType;
  label: string;
  description: string;
  example: string;
}[] = [
  {
    id: "notes",
    label: "Catatan & Log",
    description: "Timeline catatan Markdown + lampiran foto/audio",
    example: "Skripsi, Ide Bisnis, Resep Masak",
  },
  {
    id: "checklist",
    label: "Checklist / Tugas",
    description: "Daftar item yang bisa dicentang selesai + prioritas & deadline",
    example: "Daftar Belanja, To-Do Project, Packing",
  },
  {
    id: "tracker",
    label: "Tracker Angka",
    description: "Catat angka & satuan otomatis dihitung total & rata-rata",
    example: "Servis Motor (km), Berat Badan (kg), Jam Belajar",
  },
  {
    id: "collection",
    label: "Koleksi & Bookmark",
    description: "Kartu item lengkap dengan link, status, & rating",
    example: "Daftar Film, Wishlist, Artikel & Tools",
  },
];

export const COLOR_STYLES: Record<
  CategoryColor,
  {
    badge: string;
    dot: string;
    iconBg: string;
    iconText: string;
    ring: string;
  }
> = {
  sky: {
    badge: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20",
    dot: "bg-sky-500",
    iconBg: "bg-sky-500/12",
    iconText: "text-sky-600 dark:text-sky-400",
    ring: "ring-sky-500/30",
  },
  emerald: {
    badge:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    dot: "bg-emerald-500",
    iconBg: "bg-emerald-500/12",
    iconText: "text-emerald-600 dark:text-emerald-400",
    ring: "ring-emerald-500/30",
  },
  orange: {
    badge:
      "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20",
    dot: "bg-orange-500",
    iconBg: "bg-orange-500/12",
    iconText: "text-orange-600 dark:text-orange-400",
    ring: "ring-orange-500/30",
  },
  indigo: {
    badge:
      "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20",
    dot: "bg-indigo-500",
    iconBg: "bg-indigo-500/12",
    iconText: "text-indigo-600 dark:text-indigo-400",
    ring: "ring-indigo-500/30",
  },
  violet: {
    badge:
      "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20",
    dot: "bg-violet-500",
    iconBg: "bg-violet-500/12",
    iconText: "text-violet-600 dark:text-violet-400",
    ring: "ring-violet-500/30",
  },
  amber: {
    badge:
      "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
    dot: "bg-amber-500",
    iconBg: "bg-amber-500/12",
    iconText: "text-amber-600 dark:text-amber-400",
    ring: "ring-amber-500/30",
  },
  rose: {
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20",
    dot: "bg-rose-500",
    iconBg: "bg-rose-500/12",
    iconText: "text-rose-600 dark:text-rose-400",
    ring: "ring-rose-500/30",
  },
  teal: {
    badge: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20",
    dot: "bg-teal-500",
    iconBg: "bg-teal-500/12",
    iconText: "text-teal-600 dark:text-teal-400",
    ring: "ring-teal-500/30",
  },
  slate: {
    badge:
      "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-500/20",
    dot: "bg-zinc-500",
    iconBg: "bg-zinc-500/12",
    iconText: "text-zinc-600 dark:text-zinc-400",
    ring: "ring-zinc-500/30",
  },
};

export const DAY_NAMES_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const;

export const FINANCE_SUBCATEGORIES = [
  "Makan & Minum",
  "Ngopi",
  "Transportasi",
  "Gym & Kesehatan",
  "Kuliah & Buku",
  "Tagihan & Kuota",
  "Belanja",
  "Hiburan",
  "Pemasukan / Gaji",
  "Lainnya",
] as const;

export const AVAILABLE_ICONS = [
  "Sun",
  "Wallet",
  "Dumbbell",
  "CalendarDays",
  "BookOpen",
  "Trophy",
  "Sparkles",
  "CheckSquare",
  "Activity",
  "Bookmark",
  "Lightbulb",
  "Code2",
  "Car",
  "Film",
  "ShoppingBag",
  "Utensils",
  "Heart",
  "GraduationCap",
  "Folder",
] as const;
