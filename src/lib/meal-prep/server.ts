import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  MealPrepBatch,
  MealPrepHoliday,
  MealPrepSettings,
  MealPrepSlot,
  MealPrepWorkspaceData,
} from "./types";

export function generateShareToken(): string {
  // Clean lowercase token (~16 chars, no confusing l/I/O/0) — never breaks or clips in WhatsApp
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(10);
  let suffix = "";
  for (let i = 0; i < 10; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `marlika-${suffix}`;
}

export async function ensureMealPrepSettings(
  supabase: SupabaseClient,
  userId: string
): Promise<MealPrepSettings> {
  const { data: existing } = await supabase
    .from("meal_prep_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing) {
    return existing as MealPrepSettings;
  }

  const token = generateShareToken();
  const { data: inserted, error } = await supabase
    .from("meal_prep_settings")
    .insert({
      user_id: userId,
      caterer_name: "Cece Marlika",
      share_token: token,
      share_enabled: true,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    throw new Error(
      error?.message ||
        "Tabel meal_prep belum dibuat. Jalankan 002_meal_prep.sql di Supabase SQL Editor."
    );
  }

  return inserted as MealPrepSettings;
}

export async function fetchMealPrepWorkspace(
  supabase: SupabaseClient,
  userId: string
): Promise<MealPrepWorkspaceData> {
  const settings = await ensureMealPrepSettings(supabase, userId);

  const [batchesRes, slotsRes, holidaysRes] = await Promise.all([
    supabase
      .from("meal_prep_batches")
      .select("*")
      .eq("user_id", userId)
      .order("is_active", { ascending: false })
      .order("sort_order", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("meal_prep_slots")
      .select("*")
      .eq("user_id", userId)
      .order("slot_number", { ascending: true }),
    supabase
      .from("meal_prep_holidays")
      .select("*")
      .eq("user_id", userId)
      .order("holiday_date", { ascending: true }),
  ]);

  let batches = (batchesRes.data || []) as MealPrepBatch[];

  // Auto-seed an initial active Batch 1 if none exist yet
  if (batches.length === 0) {
    const { data: seeded } = await supabase
      .from("meal_prep_batches")
      .insert({
        user_id: userId,
        name: "Batch 1",
        period_label: "Batch Aktif",
        total_quota: 14,
        is_active: true,
        sort_order: 1,
      })
      .select("*")
      .single();
    if (seeded) batches = [seeded as MealPrepBatch];
  }

  return {
    settings,
    batches,
    slots: (slotsRes.data || []) as MealPrepSlot[],
    holidays: (holidaysRes.data || []) as MealPrepHoliday[],
  };
}

/**
 * Resolves owner user_id strictly from a valid, active Meal Prep share_token.
 * NEVER grants access to any non-meal-prep tables.
 */
export async function resolveMealPrepPortalToken(
  admin: SupabaseClient,
  token: string
): Promise<{ userId: string; settings: MealPrepSettings } | null> {
  const clean = token.trim();
  if (!clean || clean.length < 12) return null;

  const { data } = await admin
    .from("meal_prep_settings")
    .select("*")
    .eq("share_token", clean)
    .eq("share_enabled", true)
    .maybeSingle();

  if (!data) return null;
  return {
    userId: data.user_id as string,
    settings: data as MealPrepSettings,
  };
}

/**
 * Computes next sequential slot_number for a batch.
 */
export async function getNextSlotNumber(
  supabase: SupabaseClient,
  batchId: string
): Promise<number> {
  const { data } = await supabase
    .from("meal_prep_slots")
    .select("slot_number")
    .eq("batch_id", batchId)
    .order("slot_number", { ascending: false })
    .limit(1);

  const maxNo = data?.[0]?.slot_number ? Number(data[0].slot_number) : 0;
  return maxNo + 1;
}
