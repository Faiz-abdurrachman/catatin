import type { SupabaseClient } from "@supabase/supabase-js";
import { composeMenuName, serializeMealComponents } from "./components";
import {
  fetchMealPrepWorkspace,
  generateShareToken,
  getNextSlotNumber,
} from "./server";
import type { MealStatus, MealTime } from "./types";

const VALID_TIMES: MealTime[] = ["Pagi", "Siang", "Malam", "Snack"];
const VALID_STATUSES: MealStatus[] = ["Belum", "Dimasak", "Terkirim"];

function sanitizeTime(v: unknown): MealTime {
  return VALID_TIMES.includes(v as MealTime) ? (v as MealTime) : "Siang";
}

function sanitizeStatus(v: unknown): MealStatus {
  return VALID_STATUSES.includes(v as MealStatus) ? (v as MealStatus) : "Belum";
}

async function renumberBatchSlots(
  supabase: SupabaseClient,
  userId: string,
  batchId: string
) {
  const { data } = await supabase
    .from("meal_prep_slots")
    .select("id, slot_number")
    .eq("user_id", userId)
    .eq("batch_id", batchId)
    .order("slot_number", { ascending: true })
    .order("created_at", { ascending: true });

  const list = (data || []) as Array<{ id: string; slot_number: number }>;
  const updates: PromiseLike<unknown>[] = [];
  list.forEach((row, idx) => {
    const desired = idx + 1;
    if (Number(row.slot_number) !== desired) {
      updates.push(
        supabase
          .from("meal_prep_slots")
          .update({ slot_number: desired })
          .eq("id", row.id)
          .eq("user_id", userId)
      );
    }
  });
  if (updates.length > 0) {
    await Promise.all(updates);
  }
}

export async function executeMealPrepAction(params: {
  supabase: SupabaseClient;
  userId: string;
  actor: "owner" | "caterer";
  body: Record<string, unknown>;
}) {
  const { supabase, userId, actor, body } = params;
  const action = String(body.action || "");

  switch (action) {
    case "apply_ai_plan": {
      const batchId = String(body.batch_id || "");
      if (!batchId) throw new Error("batch_id wajib diisi.");

      const operations = Array.isArray(body.operations)
        ? (body.operations as Record<string, unknown>[])
        : [];
      const rawNewSlots = Array.isArray(body.slots)
        ? (body.slots as Record<string, unknown>[])
        : [];
      const rawNewHolidays = Array.isArray(body.holidays)
        ? (body.holidays as Record<string, unknown>[])
        : [];

      const deletedSlotIds = new Set<string>();
      let needsRenumber = false;

      // 1. Delete slots
      for (const op of operations) {
        if (op.op !== "delete_slot") continue;
        const slotId = String(op.slot_id || "");
        if (!slotId) continue;
        await supabase
          .from("meal_prep_slots")
          .delete()
          .eq("id", slotId)
          .eq("user_id", userId);
        deletedSlotIds.add(slotId);
        needsRenumber = true;
      }

      // 2. Merge 2+ slots into 1 (keep earliest slot, delete the rest)
      for (const op of operations) {
        if (op.op !== "merge_slots") continue;
        const ids = (Array.isArray(op.slot_ids) ? op.slot_ids : [])
          .map((x) => String(x || ""))
          .filter((id) => id && !deletedSlotIds.has(id));
        if (ids.length < 2) continue;

        const { data: existingRows } = await supabase
          .from("meal_prep_slots")
          .select("*")
          .eq("user_id", userId)
          .in("id", ids)
          .order("slot_number", { ascending: true });

        const rows = (existingRows || []) as Array<Record<string, unknown>>;
        if (rows.length < 2) continue;

        const survivor = rows[0];
        const survivorId = String(survivor.id);
        const removeIds = rows.slice(1).map((r) => String(r.id));

        const protein = String(op.protein || "").trim();
        const carbs = String(op.carbs || "").trim();
        const fiber = String(op.fiber || "").trim();
        const mergedMenu = composeMenuName(
          String(op.menu || rows.map((r) => String(r.menu || "")).join(", ")),
          { protein, carbs, fiber }
        );
        const mergedStatus = op.status
          ? sanitizeStatus(op.status)
          : sanitizeStatus(survivor.status);

        const mergedNotes = serializeMealComponents({
          protein,
          carbs,
          fiber,
          plainNotes: String(op.notes || ""),
        });

        await supabase
          .from("meal_prep_slots")
          .update({
            menu: mergedMenu,
            meal_date: op.meal_date
              ? String(op.meal_date).slice(0, 10)
              : survivor.meal_date,
            meal_time: op.meal_time
              ? sanitizeTime(op.meal_time)
              : sanitizeTime(survivor.meal_time),
            status: mergedStatus,
            is_done: mergedStatus === "Terkirim",
            notes: mergedNotes,
            updated_at: new Date().toISOString(),
          })
          .eq("id", survivorId)
          .eq("user_id", userId);

        if (removeIds.length > 0) {
          await supabase
            .from("meal_prep_slots")
            .delete()
            .eq("user_id", userId)
            .in("id", removeIds);
          removeIds.forEach((id) => deletedSlotIds.add(id));
          needsRenumber = true;
        }
      }

      // 3. Update existing slots
      for (const op of operations) {
        if (op.op !== "update_slot") continue;
        const slotId = String(op.slot_id || "");
        if (!slotId || deletedSlotIds.has(slotId)) continue;

        const patch: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (op.meal_date !== undefined) {
          patch.meal_date = op.meal_date ? String(op.meal_date).slice(0, 10) : null;
        }
        if (op.meal_time !== undefined) patch.meal_time = sanitizeTime(op.meal_time);
        if (op.status !== undefined) {
          const st = sanitizeStatus(op.status);
          patch.status = st;
          patch.is_done = st === "Terkirim";
        }
        const hasCompFields =
          op.protein !== undefined ||
          op.carbs !== undefined ||
          op.fiber !== undefined;
        if (op.menu !== undefined || hasCompFields) {
          const composed = composeMenuName(
            op.menu !== undefined ? String(op.menu) : "",
            {
              protein: String(op.protein || ""),
              carbs: String(op.carbs || ""),
              fiber: String(op.fiber || ""),
            }
          );
          if (composed) patch.menu = composed;
        }
        if (hasCompFields) {
          patch.notes = serializeMealComponents({
            protein: String(op.protein || ""),
            carbs: String(op.carbs || ""),
            fiber: String(op.fiber || ""),
            plainNotes: String(op.notes || ""),
          });
        } else if (op.notes !== undefined) {
          patch.notes = String(op.notes).trim();
        }

        await supabase
          .from("meal_prep_slots")
          .update(patch)
          .eq("id", slotId)
          .eq("user_id", userId);
      }

      // 4. Delete holidays
      for (const op of operations) {
        if (op.op !== "delete_holiday") continue;
        const holId = String(op.holiday_id || "");
        if (!holId) continue;
        await supabase
          .from("meal_prep_holidays")
          .delete()
          .eq("id", holId)
          .eq("user_id", userId);
      }

      // 5. Renumber remaining slots before inserting new ones so slot numbers stay tidy (#1..#N)
      if (needsRenumber) {
        await renumberBatchSlots(supabase, userId, batchId);
      }

      // 6. Insert any new slots
      if (rawNewSlots.length > 0) {
        let nextNo = await getNextSlotNumber(supabase, batchId);
        const rows = rawNewSlots
          .map((s) => {
            const protein = String(s.protein || "").trim();
            const carbs = String(s.carbs || "").trim();
            const fiber = String(s.fiber || "").trim();
            const menu = composeMenuName(String(s.menu || ""), {
              protein,
              carbs,
              fiber,
            });
            const hasCompFields =
              s.protein !== undefined ||
              s.carbs !== undefined ||
              s.fiber !== undefined;
            const notes = hasCompFields
              ? serializeMealComponents({
                  protein,
                  carbs,
                  fiber,
                  plainNotes: String(s.notes || ""),
                })
              : String(s.notes || "").trim();
            const st = sanitizeStatus(s.status);
            return {
              user_id: userId,
              batch_id: batchId,
              slot_number: nextNo,
              meal_date: s.meal_date ? String(s.meal_date).slice(0, 10) : null,
              meal_time: sanitizeTime(s.meal_time),
              menu,
              status: st,
              is_done: Boolean(s.is_done) || st === "Terkirim",
              notes,
              created_by: actor,
            };
          })
          .filter((r) => Boolean(r.menu))
          .map((r) => ({ ...r, slot_number: nextNo++ }));

        if (rows.length > 0) {
          const { error } = await supabase.from("meal_prep_slots").insert(rows);
          if (error) throw new Error(error.message);
        }
      }

      // 7. Insert any new holidays
      if (rawNewHolidays.length > 0) {
        const holRows = rawNewHolidays
          .filter((h) => Boolean(h.holiday_date))
          .map((h) => ({
            user_id: userId,
            batch_id: batchId,
            holiday_date: String(h.holiday_date).slice(0, 10),
            reason: String(h.reason || "Libur masak").trim(),
            created_by: actor,
          }));
        if (holRows.length > 0) {
          const { error } = await supabase
            .from("meal_prep_holidays")
            .insert(holRows);
          if (error) throw new Error(error.message);
        }
      }

      break;
    }

    case "add_slots": {
      const batchId = String(body.batch_id || "");
      const rawSlots = Array.isArray(body.slots)
        ? (body.slots as Record<string, unknown>[])
        : [];
      if (!batchId || rawSlots.length === 0) {
        throw new Error("Batch dan minimal 1 menu wajib diisi.");
      }

      let nextNo = await getNextSlotNumber(supabase, batchId);
      const rows = rawSlots
        .map((s) => {
          const protein = String(s.protein || "").trim();
          const carbs = String(s.carbs || "").trim();
          const fiber = String(s.fiber || "").trim();
          const menu = composeMenuName(String(s.menu || ""), {
            protein,
            carbs,
            fiber,
          });
          const hasCompFields =
            s.protein !== undefined ||
            s.carbs !== undefined ||
            s.fiber !== undefined;
          const notes = hasCompFields
            ? serializeMealComponents({
                protein,
                carbs,
                fiber,
                plainNotes: String(s.notes || ""),
              })
            : String(s.notes || "").trim();

          return {
            user_id: userId,
            batch_id: batchId,
            slot_number: nextNo,
            meal_date: s.meal_date ? String(s.meal_date).slice(0, 10) : null,
            meal_time: sanitizeTime(s.meal_time),
            menu,
            status: sanitizeStatus(s.status),
            is_done: Boolean(s.is_done) || sanitizeStatus(s.status) === "Terkirim",
            notes,
            created_by: actor,
          };
        })
        .filter((r) => Boolean(r.menu))
        .map((r) => ({ ...r, slot_number: nextNo++ }));

      if (rows.length === 0) {
        throw new Error(
          "Isi minimal Nama Menu atau salah satu dari Protein / Karbohidrat / Serat."
        );
      }
      const { error } = await supabase.from("meal_prep_slots").insert(rows);
      if (error) throw new Error(error.message);
      break;
    }

    case "update_slot": {
      const slotId = String(body.slot_id || "");
      if (!slotId) throw new Error("slot_id wajib diisi.");

      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (body.meal_date !== undefined) {
        patch.meal_date = body.meal_date ? String(body.meal_date).slice(0, 10) : null;
      }
      if (body.meal_time !== undefined) patch.meal_time = sanitizeTime(body.meal_time);

      const hasCompFields =
        body.protein !== undefined ||
        body.carbs !== undefined ||
        body.fiber !== undefined;
      if (body.menu !== undefined || hasCompFields) {
        const composed = composeMenuName(
          body.menu !== undefined ? String(body.menu) : "",
          {
            protein: String(body.protein || ""),
            carbs: String(body.carbs || ""),
            fiber: String(body.fiber || ""),
          }
        );
        if (composed) patch.menu = composed;
      }
      if (body.status !== undefined) patch.status = sanitizeStatus(body.status);
      if (body.is_done !== undefined) patch.is_done = Boolean(body.is_done);
      if (hasCompFields) {
        patch.notes = serializeMealComponents({
          protein: String(body.protein || ""),
          carbs: String(body.carbs || ""),
          fiber: String(body.fiber || ""),
          plainNotes: String(body.notes || ""),
        });
      } else if (body.notes !== undefined) {
        patch.notes = String(body.notes).trim();
      }

      const { error } = await supabase
        .from("meal_prep_slots")
        .update(patch)
        .eq("id", slotId)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
      break;
    }

    case "delete_slot": {
      const slotId = String(body.slot_id || "");
      if (!slotId) throw new Error("slot_id wajib diisi.");
      const { data: targetRow } = await supabase
        .from("meal_prep_slots")
        .select("batch_id")
        .eq("id", slotId)
        .eq("user_id", userId)
        .maybeSingle();

      const { error } = await supabase
        .from("meal_prep_slots")
        .delete()
        .eq("id", slotId)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);

      if (targetRow?.batch_id) {
        await renumberBatchSlots(supabase, userId, String(targetRow.batch_id));
      }
      break;
    }

    case "add_holidays": {
      const batchId = String(body.batch_id || "");
      const rawHols = Array.isArray(body.holidays)
        ? (body.holidays as Record<string, unknown>[])
        : [];
      if (!batchId || rawHols.length === 0) {
        throw new Error("Tanggal libur masak wajib diisi.");
      }
      const rows = rawHols
        .filter((h) => Boolean(h.holiday_date))
        .map((h) => ({
          user_id: userId,
          batch_id: batchId,
          holiday_date: String(h.holiday_date).slice(0, 10),
          reason: String(h.reason || "Libur masak").trim(),
          created_by: actor,
        }));
      const { error } = await supabase.from("meal_prep_holidays").insert(rows);
      if (error) throw new Error(error.message);
      break;
    }

    case "delete_holiday": {
      const holidayId = String(body.holiday_id || "");
      if (!holidayId) throw new Error("holiday_id wajib diisi.");
      const { error } = await supabase
        .from("meal_prep_holidays")
        .delete()
        .eq("id", holidayId)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
      break;
    }

    case "create_batch": {
      const name = String(body.name || "").trim();
      const periodLabel = String(body.period_label || "").trim();
      const totalQuota = Math.max(1, Math.min(200, Number(body.total_quota || 14)));
      if (!name) throw new Error("Nama batch wajib diisi.");

      // Mark previous active batches inactive so the new batch becomes active
      await supabase
        .from("meal_prep_batches")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("is_active", true);

      const { data: maxRow } = await supabase
        .from("meal_prep_batches")
        .select("sort_order")
        .eq("user_id", userId)
        .order("sort_order", { ascending: false })
        .limit(1);

      const nextSort = (maxRow?.[0]?.sort_order ? Number(maxRow[0].sort_order) : 0) + 1;

      const { error } = await supabase.from("meal_prep_batches").insert({
        user_id: userId,
        name,
        period_label: periodLabel,
        total_quota: totalQuota,
        is_active: true,
        sort_order: nextSort,
      });
      if (error) throw new Error(error.message);
      break;
    }

    case "set_active_batch": {
      const batchId = String(body.batch_id || "");
      if (!batchId) throw new Error("batch_id wajib diisi.");
      await supabase
        .from("meal_prep_batches")
        .update({ is_active: false })
        .eq("user_id", userId);
      await supabase
        .from("meal_prep_batches")
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq("id", batchId)
        .eq("user_id", userId);
      break;
    }

    // Owner-only link management actions
    case "rotate_token": {
      if (actor !== "owner") throw new Error("Hanya pemilik yang bisa mereset link.");
      const nextToken = generateShareToken();
      await supabase
        .from("meal_prep_settings")
        .update({ share_token: nextToken, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
      break;
    }

    case "toggle_share": {
      if (actor !== "owner") throw new Error("Hanya pemilik yang bisa mengubah akses link.");
      await supabase
        .from("meal_prep_settings")
        .update({
          share_enabled: Boolean(body.share_enabled),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      break;
    }

    case "update_caterer_name": {
      if (actor !== "owner") throw new Error("Hanya pemilik yang bisa mengubah nama catering.");
      const cleanName = String(body.caterer_name || "Cece Marlika").trim();
      await supabase
        .from("meal_prep_settings")
        .update({
          caterer_name: cleanName || "Cece Marlika",
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      break;
    }

    default:
      throw new Error(`Aksi tidak dikenal: ${action}`);
  }

  return fetchMealPrepWorkspace(supabase, userId);
}
