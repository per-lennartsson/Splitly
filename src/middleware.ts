import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { HOST_SESSION_COOKIE, usesHostCookies } from "@/lib/auth-cookie";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The public URL of the app, read at runtime. Behind the tunnel the request URL is not it. */
function appURL(): URL | null {
  try {
    return new URL(process.env.BETTER_AUTH_URL ?? "");
  } catch {
    return null;
  }
}

/** True only if the browser says the request comes from this exact origin. */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return request.headers.get("sec-fetch-site") === "same-origin";
  return origin === appURL()?.origin;
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    // CSRF protection for every API route. SameSite=Lax cookies are still sent
    // from sibling subdomains (same site), so only the exact origin may write.
    // Better Auth checks the origin of its own endpoints.
    if (!SAFE_METHODS.has(request.method) && !pathname.startsWith("/api/auth/") && !isSameOrigin(request)) {
      return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
    }
    // API routes answer 401 themselves.
    return NextResponse.next();
  }

  // Redirect convenience only: this runs on the Edge without a database, so it
  // can only see that a session cookie exists, not that it is valid. Every
  // protected page and API route verifies the session itself with getSession().
  const hasCookie = usesHostCookies() ? request.cookies.has(HOST_SESSION_COOKIE) : !!getSessionCookie(request);
  if (hasCookie) return NextResponse.next();

  const url = new URL("/login", appURL() ?? request.nextUrl);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

// All of /api for the origin check; the rest are the pages that need a login.
export const config = {
  matcher: ["/api/:path*", "/households/:path*", "/account"],
};
