import { NextResponse } from "next/server";
import { parseMealPrepVoiceOrText } from "@/lib/ai/meal-prep";
import { resolveMealPrepPortalToken } from "@/lib/meal-prep/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const maxDuration = 60;

/**
 * Voice & Text AI parser endpoint for Meal Prep.
 * Authorized either by Faiz's logged-in session OR Cece Marlika's valid share token.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const portalToken = String(body.portalToken || "").trim();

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
      }
    } else {
      const auth = await getAuthenticatedOwner();
      if (auth.mode === "supabase" && !auth.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const text = String(body.text || "").trim();
    const audioBase64 = body.audioBase64 ? String(body.audioBase64) : undefined;
    const audioMimeType = body.audioMimeType
      ? String(body.audioMimeType)
      : undefined;

    if (!text && !audioBase64) {
      return NextResponse.json(
        { error: "Rekam suara atau ketik menu terlebih dahulu." },
        { status: 400 }
      );
    }

    const result = await parseMealPrepVoiceOrText({
      text,
      audioBase64,
      audioMimeType,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[API /api/meal-prep/parse Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses suara." },
      { status: 500 }
    );
  }
}
