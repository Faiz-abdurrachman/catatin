/**
 * One-command importer for `/home/faiz/Downloads/Meal prep paiz.xlsx` into Supabase.
 * Run after executing `supabase/migrations/002_meal_prep.sql`:
 *   node scripts/import-meal-prep.mjs
 */
import crypto from "crypto";
import fs from "fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  fs
    .readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [
      l.slice(0, l.indexOf("=")).trim(),
      l.slice(l.indexOf("=") + 1).trim(),
    ])
);

const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

// Exact data extracted from `/home/faiz/Downloads/Meal prep paiz.xlsx` -> Sheet "Batch 1 (Aktif)"
const BATCH_1_SLOTS = [
  {
    slot_number: 1,
    meal_date: "2026-12-01",
    meal_time: "Siang",
    menu: "Tempe bakar sambal, talas rebus, lalapan",
    status: "Terkirim",
    is_done: true,
  },
  {
    slot_number: 2,
    meal_date: "2026-12-01",
    meal_time: "Siang",
    menu: "Tumis selada air, dada ayam panggang",
    status: "Terkirim",
    is_done: true,
  },
  {
    slot_number: 3,
    meal_date: "2026-12-01",
    meal_time: "Malam",
    menu: "Sayur bening bayam, perkedel jagung",
    status: "Terkirim",
    is_done: true,
  },
  {
    slot_number: 4,
    meal_date: "2026-12-02",
    meal_time: "Siang",
    menu: "Pepes tahu jamur, nasi merah",
    status: "Dimasak",
    is_done: true,
  },
  {
    slot_number: 5,
    meal_date: "2026-12-03",
    meal_time: "Siang",
    menu: "Sup ayam jahe, brokoli kukus",
    status: "Belum",
    is_done: true,
  },
  {
    slot_number: 6,
    meal_date: "2026-12-03",
    meal_time: "Malam",
    menu: "Sup ayam jahe, brokoli kukus",
    status: "Belum",
    is_done: true,
  },
  {
    slot_number: 7,
    meal_date: "2026-12-04",
    meal_time: "Siang",
    menu: "Sup ayam jahe, brokoli kukus",
    status: "Belum",
    is_done: true,
  },
  {
    slot_number: 8,
    meal_date: "2026-12-05",
    meal_time: "Malam",
    menu: "Sup ayam jahe, brokoli kukus",
    status: "Belum",
    is_done: true,
  },
];

const BATCH_1_HOLIDAYS = [
  {
    holiday_date: "2026-12-09",
    reason: "Libur masak — ada acara kampus/luar",
  },
];

async function main() {
  // 1. Resolve owner user_id
  const { data: usersData, error: uErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 50,
  });
  if (uErr || !usersData?.users?.length) {
    throw new Error("User Supabase belum ditemukan. Login dulu sekali di web.");
  }
  const allowedEmail = (env.ALLOWED_OWNER_EMAIL || "").trim().toLowerCase();
  const owner =
    usersData.users.find((u) => u.email?.toLowerCase() === allowedEmail) ||
    usersData.users[0];

  // 2. Ensure settings & share token exist
  let { data: settings } = await admin
    .from("meal_prep_settings")
    .select("*")
    .eq("user_id", owner.id)
    .maybeSingle();

  if (!settings) {
    const shareToken = crypto.randomBytes(24).toString("base64url");
    const { data: created, error } = await admin
      .from("meal_prep_settings")
      .insert({
        user_id: owner.id,
        caterer_name: "Cece Marlika",
        share_token: shareToken,
        share_enabled: true,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    settings = created;
  }

  // 3. Check if Batch 1 already imported (idempotent)
  const { data: existingBatches } = await admin
    .from("meal_prep_batches")
    .select("*")
    .eq("user_id", owner.id)
    .eq("name", "Batch 1");

  let batch = existingBatches?.[0];
  if (!batch) {
    const { data: createdBatch, error } = await admin
      .from("meal_prep_batches")
      .insert({
        user_id: owner.id,
        name: "Batch 1",
        period_label: "Mulai 08 Des 2026",
        total_quota: 14,
        is_active: true,
        sort_order: 1,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    batch = createdBatch;
  }

  const { data: existingSlots } = await admin
    .from("meal_prep_slots")
    .select("id")
    .eq("batch_id", batch.id);

  if (!existingSlots || existingSlots.length === 0) {
    const { error: sErr } = await admin.from("meal_prep_slots").insert(
      BATCH_1_SLOTS.map((s) => ({
        ...s,
        user_id: owner.id,
        batch_id: batch.id,
        notes: "",
        created_by: "caterer",
      }))
    );
    if (sErr) throw new Error(sErr.message);
  }

  const { data: existingHols } = await admin
    .from("meal_prep_holidays")
    .select("id")
    .eq("batch_id", batch.id);

  if (!existingHols || existingHols.length === 0) {
    const { error: hErr } = await admin.from("meal_prep_holidays").insert(
      BATCH_1_HOLIDAYS.map((h) => ({
        ...h,
        user_id: owner.id,
        batch_id: batch.id,
        created_by: "owner",
      }))
    );
    if (hErr) throw new Error(hErr.message);
  }

  const baseUrl = (env.NEXT_PUBLIC_APP_URL || "https://catatin-sepia.vercel.app").replace(
    /\/$/,
    ""
  );
  console.log("✅ Import Meal Prep Batch 1 selesai!");
  console.log(`   Owner: ${owner.email}`);
  console.log(`   Batch: ${batch.name} (${BATCH_1_SLOTS.length}/14 terpakai, sisa 6 kuota, 1 libur masak)`);
  console.log(`   Link Portal Cece Marlika: ${baseUrl}/m/${settings.share_token}`);
}

main().catch((err) => {
  console.error("❌ Error:", err.message);
  process.exit(1);
});
