import type { User } from "@supabase/supabase-js";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "./server";

export function getAllowedOwnerEmail(): string | null {
  const email = process.env.ALLOWED_OWNER_EMAIL?.trim().toLowerCase();
  if (!email || email === "faiz@example.com") return null;
  return email;
}

export function isAllowedOwnerEmail(email?: string | null): boolean {
  const allowed = getAllowedOwnerEmail();
  // If ALLOWED_OWNER_EMAIL is configured, enforce exact match
  if (allowed) {
    return Boolean(email && email.trim().toLowerCase() === allowed);
  }
  // If not configured yet during early dev, still require an authenticated email
  return Boolean(email);
}

export async function getAuthenticatedOwner(): Promise<{
  mode: "supabase" | "local-preview";
  user: User | null;
  error?: string;
}> {
  if (!isServerSupabaseConfigured()) {
    return { mode: "local-preview", user: null };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { mode: "local-preview", user: null };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { mode: "supabase", user: null, error: "Unauthorized" };
  }

  if (!isAllowedOwnerEmail(user.email)) {
    return {
      mode: "supabase",
      user: null,
      error: "Akun Google ini tidak diizinkan mengakses Catatin pribadi ini.",
    };
  }

  return { mode: "supabase", user };
}

/**
 * Resolves the single owner's Supabase user_id for Telegram Webhook & Cron jobs.
 */
export async function resolveOwnerUserIdForSystemJob(): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const allowedEmail = getAllowedOwnerEmail();
  const { data, error } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 50,
  });

  if (error || !data?.users?.length) return null;

  if (allowedEmail) {
    const match = data.users.find(
      (u) => u.email?.trim().toLowerCase() === allowedEmail
    );
    return match?.id ?? null;
  }

  return data.users[0]?.id ?? null;
}
