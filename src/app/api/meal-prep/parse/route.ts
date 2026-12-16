import { NextResponse } from "next/server";
import { parseMealPrepVoiceOrText } from "@/lib/ai/meal-prep";
import {
  fetchMealPrepWorkspace,
  resolveMealPrepPortalToken,
} from "@/lib/meal-prep/server";
import type { MealPrepHoliday, MealPrepSlot } from "@/lib/meal-prep/types";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export const maxDuration = 60;

/**
 * Voice & Text AI parser + batch tidy assistant endpoint for Meal Prep.
 * Authorized either by Faiz's logged-in session OR Cece Marlika's valid share token.
 * Strictly loads ONLY meal_prep_* context of the active batch so AI can plan
 * multi-action batch edits/deletes/merges/additions safely.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const portalToken = String(body.portalToken || "").trim();
    const requestedBatchId = String(body.batchId || "").trim();

    let existingSlots: MealPrepSlot[] = [];
    let existingHolidays: MealPrepHoliday[] = [];

    if (portalToken) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const resolved = await resolveMealPrepPortalToken(admin, portalToken);
        if (!resolved) {
          return NextResponse.json(
            { error: "Link portal tidak valid." },
            { status: 403 }
          );
        }
        const ws = await fetchMealPrepWorkspace(admin, resolved.userId);
        const activeBatch =
          ws.batches.find((b) => b.id === requestedBatchId) ||
          ws.batches.find((b) => b.is_active) ||
          ws.batches[0];
        if (activeBatch) {
          existingSlots = ws.slots.filter((s) => s.batch_id === activeBatch.id);
          existingHolidays = ws.holidays.filter(
            (h) => h.batch_id === activeBatch.id
          );
        }
      }
    } else {
      const auth = await getAuthenticatedOwner();
      if (auth.mode === "supabase" && !auth.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (auth.user) {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          const ws = await fetchMealPrepWorkspace(supabase, auth.user.id);
          const activeBatch =
            ws.batches.find((b) => b.id === requestedBatchId) ||
            ws.batches.find((b) => b.is_active) ||
            ws.batches[0];
          if (activeBatch) {
            existingSlots = ws.slots.filter((s) => s.batch_id === activeBatch.id);
            existingHolidays = ws.holidays.filter(
              (h) => h.batch_id === activeBatch.id
            );
          }
        }
      }
    }

    const text = String(body.text || "").trim();
    const audioBase64 = body.audioBase64 ? String(body.audioBase64) : undefined;
    const audioMimeType = body.audioMimeType
      ? String(body.audioMimeType)
      : undefined;

    if (!text && !audioBase64) {
      return NextResponse.json(
        { error: "Rekam suara atau ketik perintah terlebih dahulu." },
        { status: 400 }
      );
    }

    const result = await parseMealPrepVoiceOrText({
      text,
      audioBase64,
      audioMimeType,
      existingSlots,
      existingHolidays,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[API /api/meal-prep/parse Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses AI." },
      { status: 500 }
    );
  }
}
