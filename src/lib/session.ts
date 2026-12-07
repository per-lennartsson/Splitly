import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import type { Locale } from "@/lib/i18n/translations";

export interface AppSession {
  user: { id: string; email: string; name: string; locale: Locale };
}

/**
 * The signed-in user for server components and route handlers, or null. Checks
 * the session against the database; the middleware only looks for a cookie, so
 * every protected page and route must call this.
 */
export async function getSession(): Promise<AppSession | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
    // Refreshing here could not update the cookie, so leave it to the client's
    // /api/auth/get-session call (see app/providers.tsx).
    query: { disableRefresh: true },
  });
  if (!session) return null;
  const { id, email, name, locale } = session.user;
  return { user: { id, email, name, locale: locale === "sv" ? "sv" : "en" } };
}
