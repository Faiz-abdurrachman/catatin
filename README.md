# Catatin — Personal Second Brain

Satu aplikasi pencatatan serba bisa untuk keseharian, keuangan, gym, jadwal kuliah, materi belajar, kategori custom bebas, dan brankas password terenkripsi end-to-end.

## Fitur Utama

- **3 Pintu Masuk Zero-Friction:**
  1. **PWA Chat-First (Web & HP Android)** — ketik/tempel campur aduk, paste screenshot (`Ctrl+V`), rekam suara (Voice Note), atau foto langsung.
  2. **Android Mobile Share Sheet** — install sebagai PWA di Chrome Android lalu langsung *Share -> Catatin* dari WA, Galeri, atau Browser.
  3. **Telegram Bot Serverless (Webhook)** — lempar teks, VN, atau foto ke bot pribadi, langsung dapat preview AI dengan tombol inline `[✅ Simpan Semua]` / `[✏️ Edit di Web]` / `[🗑️ Batal]`.
- **AI Chaos-to-Order (Gemini 2.5 Flash Multimodal):** 1 input berantakan otomatis dipecah ke masing-masing kategori lengkap dengan tanggal WIB, nominal rupiah, gerakan gym, atau jadwal, lalu dikonfirmasi lewat **Preview -> 1-Klik Simpan**.
- **6 Modul Smart View + Unlimited Custom Categories:**
  - **Keseharian** (timeline + audio player + lightbox foto)
  - **Keuangan** (total bulanan, dompet/metode bayar, struk)
  - **Gym** (log set/reps/kg + deteksi **🏆 PR otomatis** + histori per gerakan)
  - **Jadwal** (kelas rutin mingguan + checklist deadline + **Telegram Morning Brief 06:30 WIB**)
  - **Materi** (grouping mata kuliah, Markdown, ringkasan AI, foto papan tulis)
  - **Kategori Custom Bebas** (4 template: Catatan, Checklist, Tracker Angka, Koleksi + deskripsi agar AI otomatis mengenali)
- **Brankas Password Zero-Knowledge (E2E Encrypted):** Terpisah di tab Brankas, dikunci Master PIN + Recovery Key, enkripsi **AES-256-GCM + PBKDF2** di browser, Quick Paste lokal (regex), **0% akses AI/Telegram**.
- **Tanya Catatin:** Global Search (`Ctrl+K`) + chat AI Q&A akurat dari seluruh catatanmu (kecuali Brankas).

---

## Panduan Setup & Deploy ke Vercel (5 Menit)

### 1. Setup Supabase
1. Buat project baru di [Supabase](https://supabase.com/dashboard).
2. Buka **SQL Editor** -> jalankan seluruh isi file [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql).
3. Buka **Authentication -> Providers -> Google** -> aktifkan Google OAuth (masukkan Client ID & Secret dari Google Cloud Console).
4. Buka **Authentication -> URL Configuration**:
   - Site URL: `https://nama-project-kamu.vercel.app`
   - Redirect URLs: tambahkan `https://nama-project-kamu.vercel.app/auth/callback` dan `http://localhost:3000/auth/callback`.

### 2. Siapkan API Key & Telegram Bot
- **Gemini API Key:** Buat gratis di [Google AI Studio](https://aistudio.google.com/apikey).
- **Telegram Bot:** Chat `@BotFather` -> `/newbot` -> salin token.
- **Telegram User ID kamu:** Chat `@userinfobot` -> salin angka `Id` kamu (hanya ID ini yang diizinkan memakai bot!).

### 3. Deploy ke Vercel
1. Hubungkan repo GitHub `Faiz-abdurrachman/catatin` di Vercel (atau jalankan `vercel --prod`).
2. Pasang semua variabel dari `.env.example` di **Vercel -> Settings -> Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOWED_OWNER_EMAIL` *(email Google pribadi kamu)*
   - `GEMINI_API_KEY`
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_USER_ID`
   - `CRON_SECRET`
   - `NEXT_PUBLIC_APP_URL` *(URL Vercel HTTPS kamu)*
3. Setelah live, buka halaman **Pengaturan (`/settings`)** di aplikasi Catatin -> klik **"Aktifkan Telegram Webhook"** dan **"Tes Morning Brief Sekarang"**.

---

## Menjalankan Lokal

```bash
npm install
cp .env.example .env.local
# (Opsional) Bisa langsung jalan tanpa .env.local dalam Mode Pratinjau Lokal
npm run dev
```
