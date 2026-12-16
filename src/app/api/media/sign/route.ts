import { NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * On-demand media signed URL endpoint for older entries not pre-signed in initial load.
 * Strictly scoped to storage paths owned by the authenticated user (${userId}/...).
 */
export async function POST(request: Request) {
  const auth = await getAuthenticatedOwner();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase error" }, { status: 500 });
  }

  try {
    const body = (await request.json()) as { paths?: unknown };
    const rawPaths = Array.isArray(body.paths) ? body.paths : [];
    const prefix = `${auth.user.id}/`;
    const validPaths = rawPaths
      .filter(
        (p): p is string =>
          typeof p === "string" &&
          p.startsWith(prefix) &&
          !p.includes("..")
      )
      .slice(0, 20);

    if (validPaths.length === 0) {
      return NextResponse.json({ urls: {} });
    }

    const { data, error } = await supabase.storage
      .from("catatin-media")
      .createSignedUrls(validPaths, 3600);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const urls: Record<string, string> = {};
    for (const item of data || []) {
      if (item.path && item.signedUrl) {
        urls[item.path] = item.signedUrl;
      }
    }

    return NextResponse.json({ urls });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
