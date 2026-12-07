import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@/lib/auth";
import { LOCALE_COOKIE } from "@/lib/i18n/preferred-locale";
import type { Locale } from "@/lib/i18n/translations";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});

/**
 * Sends the browser to Authentik, returning to `next` (a same-site path, see
 * safeNextPath) for new and existing users alike. Failures come back to the
 * login page with ?error=, keeping `next` so a retry still ends up there.
 * Resolves with an error only if the redirect could not be started.
 */
export function signInWithAuthentik(next: string, locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=3600; SameSite=Lax`;
  return authClient.signIn.social({
    provider: "authentik",
    callbackURL: next,
    errorCallbackURL: `/login?next=${encodeURIComponent(next)}`,
  });
}
