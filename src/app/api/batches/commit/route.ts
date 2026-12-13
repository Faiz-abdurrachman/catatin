import { NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { commitPreviewItemsServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RawMediaInput, TriagePreviewItem } from "@/lib/types";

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
    const batchId = (body.batchId as string | null) || null;
    const items = (Array.isArray(body.items) ? body.items : []) as TriagePreviewItem[];
    const rawMedia = (Array.isArray(body.rawMedia) ? body.rawMedia : []) as RawMediaInput[];

    if (items.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada item untuk disimpan." },
        { status: 400 }
      );
    }

    if (auth.mode === "supabase" && auth.user) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
      }

      const result = await commitPreviewItemsServer({
        supabase,
        userId: auth.user.id,
        batchId,
        items,
        rawMedia,
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({
      committedCount: items.length,
      createdCategories: [],
      newPrNames: [],
    });
  } catch (err) {
    console.error("[API /api/batches/commit Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan batch." },
      { status: 500 }
    );
  }
}
