import { NextResponse } from "next/server";
import { runAskCatatin } from "@/lib/ai/ask";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { fetchUserWorkspaceServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CatatinEntry, Category } from "@/lib/types";

export const maxDuration = 60;

/**
 * "Tanya Catatin" AI Q&A endpoint.
 * Strictly isolated from vault_items & vault_config — NEVER accesses password data.
 */
export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedOwner();
    if (auth.mode === "supabase" && !auth.user) {
      return NextResponse.json(
        { error: auth.error || "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const question = String(body.question || "").trim();
    if (!question) {
      return NextResponse.json(
        { error: "Tulis pertanyaan dulu." },
        { status: 400 }
      );
    }

    let categories: Category[] = [];
    let entries: CatatinEntry[] = [];

    if (auth.mode === "supabase" && auth.user) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
      }
      const ws = await fetchUserWorkspaceServer(supabase, auth.user.id);
      categories = ws.categories;
      entries = ws.entries;
    } else {
      categories = (Array.isArray(body.categories) ? body.categories : []) as Category[];
      entries = (Array.isArray(body.entries) ? body.entries : []) as CatatinEntry[];
    }

    const result = await runAskCatatin(question, { categories, entries });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[API /api/ask Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses pertanyaan." },
      { status: 500 }
    );
  }
}
