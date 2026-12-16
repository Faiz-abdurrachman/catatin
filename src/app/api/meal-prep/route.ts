import { NextResponse } from "next/server";
import { executeMealPrepAction } from "@/lib/meal-prep/actions";
import { fetchMealPrepWorkspace } from "@/lib/meal-prep/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const auth = await getAuthenticatedOwner();
    if (auth.mode === "local-preview") {
      return NextResponse.json({ mode: "local-preview" });
    }
    if (!auth.user) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: 401 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
    }

    const data = await fetchMealPrepWorkspace(supabase, auth.user.id);
    return NextResponse.json({ mode: "supabase", ...data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat Meal Prep." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedOwner();
    if (auth.mode === "local-preview") {
      return NextResponse.json({ mode: "local-preview" });
    }
    if (!auth.user) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: 401 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const updated = await executeMealPrepAction({
      supabase,
      userId: auth.user.id,
      actor: "owner",
      body,
    });

    return NextResponse.json({ mode: "supabase", ...updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan perubahan." },
      { status: 400 }
    );
  }
}
