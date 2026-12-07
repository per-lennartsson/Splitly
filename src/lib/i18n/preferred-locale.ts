import type { Locale } from "@/lib/i18n/translations";

/** Carries the login page's language choice through the Authentik redirect. */
export const LOCALE_COOKIE = "splitly-locale";

export function preferredLocale(cookie: string | null | undefined, acceptLanguage?: string | null): Locale {
  if (cookie === "en" || cookie === "sv") return cookie;
  return acceptLanguage?.trim().toLowerCase().startsWith("sv") ? "sv" : "en";
}
