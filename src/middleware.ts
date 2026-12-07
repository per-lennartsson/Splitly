import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Redirect convenience only: this runs on the Edge without a database, so it can
 * only see that a session cookie exists, not that it is valid. Every protected
 * page and API route verifies the session itself with getSession().
 */
export function middleware(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

// API routes are deliberately not matched: they answer 401 themselves.
export const config = {
  matcher: ["/households/:path*", "/account"],
};
