import type { SupabaseClient } from "@supabase/supabase-js";
import { CORE_CATEGORIES, DEFAULT_WALLETS } from "../constants";
import type {
  CaptureBatch,
  CatatinEntry,
  Category,
  EntryMedia,
  GymExercise,
  RawMediaInput,
  TriagePreviewItem,
  Wallet,
} from "../types";
import {
  calculateEstimated1RM,
  normalizeExerciseName,
  slugify,
} from "../utils";

/**
 * Ensures first-time authenticated owner gets the 5 core smart modules & default wallets.
 */
export async function ensureUserSeededServer(
  supabase: SupabaseClient,
  userId: string
): Promise<{ categories: Category[]; wallets: Wallet[] }> {
  const [catsRes, walletsRes] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("wallets")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  let categories = (catsRes.data || []) as Category[];
  let wallets = (walletsRes.data || []) as Wallet[];

  const existingSlugs = new Set(categories.map((c) => c.slug));
  const missingCore = CORE_CATEGORIES.filter((c) => !existingSlugs.has(c.slug));

  if (missingCore.length > 0) {
    const toInsert = missingCore.map((c) => ({
      ...c,
      user_id: userId,
    }));
    await supabase
      .from("categories")
      .upsert(toInsert, { onConflict: "user_id,slug", ignoreDuplicates: true });

    const { data: refreshedCats } = await supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true });
    if (refreshedCats) {
      categories = refreshedCats as Category[];
    }
  }

  if (wallets.length === 0) {
    const wInsert = DEFAULT_WALLETS.map((w) => ({
      ...w,
      user_id: userId,
    }));
    const { data: insertedW } = await supabase
      .from("wallets")
      .upsert(wInsert, { onConflict: "user_id,name" })
      .select("*");
    wallets = (insertedW || []) as Wallet[];
  }

  return { categories, wallets };
}

/**
 * Hydrates non-vault entries for a user (used by API Workspace, API Ask, Cron Morning Brief).
 * Strictly NEVER touches vault_items or vault_config.
 */
export async function fetchUserWorkspaceServer(
  supabase: SupabaseClient,
  userId: string,
  options?: { limit?: number; preSignLimit?: number }
): Promise<{
  categories: Category[];
  wallets: Wallet[];
  entries: CatatinEntry[];
  pendingBatches: CaptureBatch[];
}> {
  const entryLimit = options?.limit ?? 400;
  const preSignLimit = options?.preSignLimit ?? 60;

  const [
    seeded,
    entriesRes,
    mediaRes,
    financeRes,
    gymSessionsRes,
    gymExRes,
    scheduleRes,
    batchesRes,
  ] = await Promise.all([
    ensureUserSeededServer(supabase, userId),
    supabase
      .from("entries")
      .select("*")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(entryLimit),
    supabase.from("entry_media").select("*").eq("user_id", userId),
    supabase.from("finance_entries").select("*").eq("user_id", userId),
    supabase.from("gym_sessions").select("*").eq("user_id", userId),
    supabase
      .from("gym_exercises")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase.from("schedule_items").select("*").eq("user_id", userId),
    supabase
      .from("capture_batches")
      .select("*")
      .eq("user_id", userId)
      .in("status", ["pending", "failed"])
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const { categories, wallets } = seeded;
  const rawEntries = entriesRes.data || [];
  const loadedEntryIds = new Set(rawEntries.map((e) => e.id as string));

  const financeMap = new Map(
    (financeRes.data || []).map((f) => [f.entry_id as string, f])
  );
  const gymSessionMap = new Map(
    (gymSessionsRes.data || []).map((g) => [g.entry_id as string, g])
  );
  const gymExBySession = new Map<string, GymExercise[]>();
  for (const ex of gymExRes.data || []) {
    const sid = ex.session_id as string;
    const list = gymExBySession.get(sid) || [];
    list.push({
      id: ex.id,
      exercise_name: ex.exercise_name,
      normalized_name: ex.normalized_name,
      sets: Number(ex.sets),
      reps: Number(ex.reps),
      weight_kg: Number(ex.weight_kg),
      estimated_1rm: Number(ex.estimated_1rm),
      is_pr: Boolean(ex.is_pr),
      notes: ex.notes || "",
      sort_order: Number(ex.sort_order || 0),
    });
    gymExBySession.set(sid, list);
  }

  const scheduleMap = new Map(
    (scheduleRes.data || []).map((s) => [s.entry_id as string, s])
  );

  // Batch sign storage URLs ONLY for the most recent loaded entries (older media signs on demand via /api/media/sign)
  const rawMediaRows = (mediaRes.data || []).filter((m) =>
    loadedEntryIds.has(m.entry_id as string)
  );
  const recentEntryIds = new Set(
    rawEntries.slice(0, preSignLimit).map((e) => e.id as string)
  );
  const storagePaths = rawMediaRows
    .filter((m) => recentEntryIds.has(m.entry_id as string))
    .map((m) => m.storage_path as string)
    .filter((p) => p && !p.startsWith("local/"));

  const signedUrlMap = new Map<string, string>();
  if (storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("catatin-media")
      .createSignedUrls(storagePaths, 3600);
    for (const s of signedList || []) {
      if (s.path && s.signedUrl) {
        signedUrlMap.set(s.path, s.signedUrl);
      }
    }
  }

  const mediaByEntry = new Map<string, EntryMedia[]>();
  for (const m of rawMediaRows) {
    const eid = m.entry_id as string;
    const list = mediaByEntry.get(eid) || [];
    list.push({
      id: m.id,
      entry_id: eid,
      storage_path: m.storage_path,
      url: signedUrlMap.get(m.storage_path),
      media_type: m.media_type,
      mime_type: m.mime_type,
      file_name: m.file_name,
      extracted_text: m.extracted_text,
    });
    mediaByEntry.set(eid, list);
  }

  const entries: CatatinEntry[] = (entriesRes.data || []).map((e) => {
    const f = financeMap.get(e.id);
    const gs = gymSessionMap.get(e.id);
    const sc = scheduleMap.get(e.id);

    return {
      id: e.id,
      user_id: e.user_id,
      category_id: e.category_id,
      batch_id: e.batch_id,
      title: e.title,
      content_md: e.content_md || "",
      ai_summary: e.ai_summary,
      metadata: e.metadata || {},
      tags: e.tags || [],
      occurred_at: e.occurred_at,
      created_at: e.created_at,
      updated_at: e.updated_at,
      media: mediaByEntry.get(e.id) || [],
      finance: f
        ? {
            tx_type: f.tx_type,
            amount_idr: Number(f.amount_idr),
            wallet_id: f.wallet_id,
            wallet_name: f.wallet_name,
            sub_category: f.sub_category,
            merchant: f.merchant,
          }
        : null,
      gym: gs
        ? {
            split_name: gs.split_name,
            total_volume: Number(gs.total_volume),
            exercises: gymExBySession.get(e.id) || [],
          }
        : null,
      schedule: sc
        ? {
            schedule_kind: sc.schedule_kind,
            day_of_week: sc.day_of_week,
            start_time: sc.start_time,
            end_time: sc.end_time,
            due_at: sc.due_at,
            location: sc.location || "",
            instructor: sc.instructor || "",
            is_completed: Boolean(sc.is_completed),
          }
        : null,
    };
  });

  const pendingBatches = (batchesRes.data || []) as CaptureBatch[];

  return { categories, wallets, entries, pendingBatches };
}

/**
 * Commits AI preview items (from Web 1-click Save or Telegram [Simpan Semua]) into structured Supabase tables,
 * including automatic PR detection for Gym exercises and optional creation of AI-suggested custom categories.
 */
export async function commitPreviewItemsServer(params: {
  supabase: SupabaseClient;
  userId: string;
  batchId?: string | null;
  items: TriagePreviewItem[];
  rawMedia?: RawMediaInput[];
}): Promise<{
  committedCount: number;
  createdCategories: Category[];
  newPrNames: string[];
}> {
  const { supabase, userId, batchId, items, rawMedia = [] } = params;
  const { categories, wallets } = await ensureUserSeededServer(supabase, userId);

  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  const walletByName = new Map(
    wallets.map((w) => [w.name.toLowerCase(), w])
  );
  const createdCategories: Category[] = [];
  const newPrNames: string[] = [];

  // Load historical max weight & 1RM per gym exercise for accurate PR detection
  const { data: histEx } = await supabase
    .from("gym_exercises")
    .select("normalized_name, weight_kg, estimated_1rm")
    .eq("user_id", userId);

  const maxWeightMap = new Map<string, number>();
  const max1RmMap = new Map<string, number>();
  for (const row of histEx || []) {
    const k = row.normalized_name as string;
    maxWeightMap.set(k, Math.max(maxWeightMap.get(k) || 0, Number(row.weight_kg || 0)));
    max1RmMap.set(k, Math.max(max1RmMap.get(k) || 0, Number(row.estimated_1rm || 0)));
  }

  let committedCount = 0;

  for (const item of items) {
    let targetCategory = catBySlug.get(item.category_slug);

    // Create AI-suggested custom category if approved by user
    if (item.suggested_category && item.approve_new_category !== false) {
      const sugSlug = slugify(
        item.suggested_category.slug || item.suggested_category.name
      );
      if (catBySlug.has(sugSlug)) {
        targetCategory = catBySlug.get(sugSlug);
      } else {
        const { data: newCat } = await supabase
          .from("categories")
          .insert({
            user_id: userId,
            slug: sugSlug,
            name: item.suggested_category.name,
            icon: item.suggested_category.icon || "Sparkles",
            color: item.suggested_category.color || "teal",
            template_type: item.suggested_category.template_type || "notes",
            ai_description: item.suggested_category.ai_description || "",
            is_system: false,
            sort_order: categories.length + createdCategories.length + 10,
          })
          .select("*")
          .single();

        if (newCat) {
          const typedCat = newCat as Category;
          catBySlug.set(typedCat.slug, typedCat);
          createdCategories.push(typedCat);
          targetCategory = typedCat;
        }
      }
    }

    if (!targetCategory) {
      targetCategory = catBySlug.get("keseharian") || categories[0];
    }

    const { data: insertedEntry, error: entryErr } = await supabase
      .from("entries")
      .insert({
        user_id: userId,
        category_id: targetCategory.id,
        batch_id: batchId || null,
        title: item.title,
        content_md: item.content_md || "",
        ai_summary: item.ai_summary || null,
        metadata: item.metadata || {},
        tags: item.tags || [],
        occurred_at: item.occurred_at || new Date().toISOString(),
      })
      .select("id")
      .single();

    if (entryErr || !insertedEntry) {
      console.error("[Commit Entry Error]", entryErr);
      continue;
    }

    const entryId = insertedEntry.id as string;
    committedCount += 1;

    // Attach media
    const mediaIndices = item.attach_media_indices || [];
    for (const mIdx of mediaIndices) {
      const m = rawMedia[mIdx];
      if (!m?.storage_path) continue;
      await supabase.from("entry_media").insert({
        user_id: userId,
        entry_id: entryId,
        storage_path: m.storage_path,
        media_type: m.media_type,
        mime_type: m.mime_type,
        file_name: m.file_name || null,
        extracted_text: item.extracted_text || null,
      });
    }

    // Finance extension
    if (targetCategory.template_type === "core_finance" || item.finance) {
      const f = item.finance || {
        tx_type: "expense" as const,
        amount_idr: 0,
        wallet_name: wallets[0]?.name || "Cash",
        sub_category: "Lainnya",
        merchant: item.title,
      };
      const matchedWallet =
        walletByName.get(f.wallet_name.toLowerCase()) ||
        wallets.find((w) =>
          w.name.toLowerCase().includes(f.wallet_name.toLowerCase())
        ) ||
        wallets[0];

      await supabase.from("finance_entries").insert({
        entry_id: entryId,
        user_id: userId,
        tx_type: f.tx_type,
        amount_idr: Math.max(0, Math.round(f.amount_idr || 0)),
        wallet_id: matchedWallet?.id || null,
        wallet_name: matchedWallet?.name || f.wallet_name || "Cash",
        sub_category: f.sub_category || "Lainnya",
        merchant: f.merchant || item.title,
      });
    }

    // Gym extension with Auto PR Detection
    if (targetCategory.template_type === "core_gym" || item.gym) {
      const g = item.gym || {
        split_name: "Workout",
        total_volume: 0,
        exercises: [],
      };
      const computedExercises = (g.exercises || []).map((ex, idx) => {
        const norm = normalizeExerciseName(ex.exercise_name);
        const est1rm = calculateEstimated1RM(ex.weight_kg, ex.reps);
        const prevMaxW = maxWeightMap.get(norm) || 0;
        const prevMax1Rm = max1RmMap.get(norm) || 0;
        const isPr =
          ex.weight_kg > 0 &&
          (prevMaxW > 0
            ? ex.weight_kg > prevMaxW || est1rm > prevMax1Rm + 0.5
            : true);

        if (isPr) {
          maxWeightMap.set(norm, Math.max(prevMaxW, ex.weight_kg));
          max1RmMap.set(norm, Math.max(prevMax1Rm, est1rm));
          newPrNames.push(`${ex.exercise_name} (${ex.weight_kg}kg)`);
        }

        return {
          user_id: userId,
          session_id: entryId,
          exercise_name: ex.exercise_name,
          normalized_name: norm,
          sets: Math.max(1, Math.round(ex.sets || 1)),
          reps: Math.max(1, Math.round(ex.reps || 1)),
          weight_kg: Number(ex.weight_kg || 0),
          estimated_1rm: est1rm,
          is_pr: isPr,
          notes: ex.notes || "",
          sort_order: idx,
        };
      });

      const totalVol = computedExercises.reduce(
        (sum, ex) => sum + ex.sets * ex.reps * ex.weight_kg,
        0
      );

      await supabase.from("gym_sessions").insert({
        entry_id: entryId,
        user_id: userId,
        split_name: g.split_name || "Workout",
        total_volume: Math.round(totalVol),
      });

      if (computedExercises.length > 0) {
        await supabase.from("gym_exercises").insert(computedExercises);
      }
    }

    // Schedule extension
    if (targetCategory.template_type === "core_schedule" || item.schedule) {
      const s = item.schedule || {
        schedule_kind: "one_time_event" as const,
        is_completed: false,
      };
      await supabase.from("schedule_items").insert({
        entry_id: entryId,
        user_id: userId,
        schedule_kind: s.schedule_kind,
        day_of_week: s.day_of_week ?? null,
        start_time: s.start_time ?? null,
        end_time: s.end_time ?? null,
        due_at: s.due_at || item.occurred_at,
        location: s.location || "",
        instructor: s.instructor || "",
        is_completed: Boolean(s.is_completed),
      });
    }
  }

  if (batchId) {
    await supabase
      .from("capture_batches")
      .update({
        status: "committed",
        ai_preview_json: items,
        updated_at: new Date().toISOString(),
      })
      .eq("id", batchId)
      .eq("user_id", userId);
  }

  return { committedCount, createdCategories, newPrNames };
}
