import { NextResponse } from "next/server";
import { getAllowedOwnerEmail, getAuthenticatedOwner } from "@/lib/supabase/auth";
import { fetchUserWorkspaceServer } from "@/lib/supabase/db-helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isTelegramConfigured } from "@/lib/telegram/bot";

export async function GET() {
  const auth = await getAuthenticatedOwner();

  const envStatus = {
    supabaseConfigured: auth.mode === "supabase",
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY &&
        !process.env.GEMINI_API_KEY.includes("your-gemini-api-key")
    ),
    telegramConfigured: isTelegramConfigured(),
    ownerEmailLocked: Boolean(getAllowedOwnerEmail()),
    cronSecretConfigured: Boolean(
      process.env.CRON_SECRET &&
        !process.env.CRON_SECRET.includes("create-another")
    ),
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
  };

  if (auth.mode === "local-preview") {
    return NextResponse.json({
      mode: "local-preview",
      envStatus,
    });
  }

  if (!auth.user) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: 401 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase client error" }, { status: 500 });
  }

  const workspace = await fetchUserWorkspaceServer(supabase, auth.user.id, {
    limit: 100,
    preSignLimit: 20,
  });

  return NextResponse.json({
    mode: "supabase",
    envStatus,
    user: {
      id: auth.user.id,
      email: auth.user.email || "",
      name:
        auth.user.user_metadata?.full_name ||
        auth.user.email?.split("@")[0] ||
        "Faiz",
      avatar_url: auth.user.user_metadata?.avatar_url,
    },
    ...workspace,
  });
}
