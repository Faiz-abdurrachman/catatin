import { NextResponse } from "next/server";
import { isAllowedOwnerEmail } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") || "/";

  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !isAllowedOwnerEmail(user.email)) {
          await supabase.auth.signOut();
          return NextResponse.redirect(
            `${origin}/login?error=unauthorized_email`
          );
        }
        const safeNext = next.startsWith("/") ? next : "/";
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
