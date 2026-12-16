import { NextResponse } from "next/server";
import { executeMealPrepAction } from "@/lib/meal-prep/actions";
import {
  fetchMealPrepWorkspace,
  resolveMealPrepPortalToken,
} from "@/lib/meal-prep/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Isolated Caterer Portal API for Cece Marlika (/m/[token]).
 * Validated strictly by secret share_token; ONLY accesses meal_prep_* tables.
 * NEVER exposes Finance, Journal, Gym, Study, Schedule, or Vault data.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Database belum dikonfigurasi." },
        { status: 503 }
      );
    }

    const resolved = await resolveMealPrepPortalToken(admin, token);
    if (!resolved) {
      return NextResponse.json(
        { error: "Link Meal Prep tidak valid atau sedang dinonaktifkan." },
        { status: 404 }
      );
    }

    const data = await fetchMealPrepWorkspace(admin, resolved.userId);
    return NextResponse.json({
      caterer_name: data.settings.caterer_name,
      batches: data.batches,
      slots: data.slots,
      holidays: data.holidays,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat portal." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Database belum dikonfigurasi." },
        { status: 503 }
      );
    }

    const resolved = await resolveMealPrepPortalToken(admin, token);
    if (!resolved) {
      return NextResponse.json(
        { error: "Link Meal Prep tidak valid atau sedang dinonaktifkan." },
        { status: 404 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const updated = await executeMealPrepAction({
      supabase: admin,
      userId: resolved.userId,
      actor: "caterer",
      body,
    });

    return NextResponse.json({
      caterer_name: updated.settings.caterer_name,
      batches: updated.batches,
      slots: updated.slots,
      holidays: updated.holidays,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan perubahan." },
      { status: 400 }
    );
  }
}
