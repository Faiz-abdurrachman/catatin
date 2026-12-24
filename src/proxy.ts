import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = [
  "/login",
  "/auth/callback",
  "/m",
  "/lomba",
  "/api/meal-prep/portal",
  "/api/meal-prep/parse",
  "/api/telegram/webhook",
  "/api/cron/morning-brief",
  "/manifest.webmanifest",
  "/sw.js",
];

function isPublicPath(pathname: string): boolean {
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname === "/favicon.ico"
  ) {
    return true;
  }
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

const PUBLIC_LOMBA_HOSTS = new Set([
  "lomba.faizzz.web.id",
  "www.lomba.faizzz.web.id",
]);

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const reqHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(":")[0]
    .trim()
    .toLowerCase();

  // Dedicated public read-only competition host (lomba.faizzz.web.id):
  // Serves ONLY the Glacial Glass public competition board at "/" and blocks all private Catatin routes/APIs.
  if (PUBLIC_LOMBA_HOSTS.has(reqHost)) {
    if (
      pathname.startsWith("/_next") ||
      pathname.startsWith("/icons") ||
      pathname === "/favicon.ico"
    ) {
      return NextResponse.next();
    }
    if (pathname === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/lomba";
      return NextResponse.rewrite(url);
    }
    if (pathname === "/lomba") {
      return NextResponse.redirect(new URL("/", request.url), 308);
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.redirect(new URL("/", request.url), 307);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Allow local preview mode cleanly before env vars are populated
  if (
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("your-project-id")
  ) {
    return NextResponse.next();
  }

  // Fast-path public routes (Portal Cece /m/*, public /lomba, Telegram webhook, Cron, PWA assets)
  // without wasting a server-to-Supabase auth.getUser() round-trip!
  if (isPublicPath(pathname) && pathname !== "/login") {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request: { headers: request.headers },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isPublicPath(pathname)) {
    if (pathname === "/login" && user) {
      const allowedEmail = process.env.ALLOWED_OWNER_EMAIL?.trim().toLowerCase();
      const isOwner =
        !allowedEmail ||
        allowedEmail === "faiz@example.com" ||
        user.email?.trim().toLowerCase() === allowedEmail;
      if (isOwner) {
        return NextResponse.redirect(new URL("/", request.url));
      }
    }
    return response;
  }

  if (!user) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Strict single-user allowlist check
  const allowedEmail = process.env.ALLOWED_OWNER_EMAIL?.trim().toLowerCase();
  if (
    allowedEmail &&
    allowedEmail !== "faiz@example.com" &&
    user.email?.trim().toLowerCase() !== allowedEmail
  ) {
    await supabase.auth.signOut();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Forbidden: owner email mismatch" },
        { status: 403 }
      );
    }
    const deniedUrl = new URL("/login?error=unauthorized_email", request.url);
    return NextResponse.redirect(deniedUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
