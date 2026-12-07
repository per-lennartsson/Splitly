import type { Locale } from "@/lib/i18n/translations";
import { t, type TranslationKey } from "@/lib/i18n/t";

const KEYS: Record<string, TranslationKey> = {
  email_not_verified: "auth.error.emailNotVerified",
  account_not_linked: "auth.error.notLinked",
  guest_account: "auth.error.guest",
  access_denied: "auth.error.cancelled",
  state_mismatch: "auth.error.expired",
  state_security_mismatch: "auth.error.expired",
  state_not_found: "auth.error.expired",
  state_invalid: "auth.error.expired",
  please_restart_the_process: "auth.error.expired",
};

/** Readable text for the ?error= code of a failed sign-in. Never echoes free text from the URL. */
export function signInErrorMessage(locale: Locale, code: string): string {
  if (Object.prototype.hasOwnProperty.call(KEYS, code)) return t(locale, KEYS[code]);
  const safeCode = /^[A-Za-z0-9_]{1,60}$/.test(code) ? code : "unknown";
  return t(locale, "auth.error.generic", { code: safeCode });
}
