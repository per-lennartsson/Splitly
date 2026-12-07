"use client";

import { useEffect, useState } from "react";
import { usePreAuthLocale } from "@/lib/i18n/use-locale";
import { t } from "@/lib/i18n/t";
import { LocaleToggle } from "@/components/locale-toggle";
import { safeNextPath } from "@/lib/safe-redirect";
import { signInWithAuthentik } from "@/lib/auth-client";
import { signInErrorMessage } from "@/lib/auth-errors";

export default function LoginPage() {
  const [locale, setLocale] = usePreAuthLocale();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  // Read after mount to avoid a hydration mismatch.
  useEffect(() => {
    setErrorCode(new URLSearchParams(window.location.search).get("error"));
    // Coming back from Authentik with the back button restores this page as it was.
    const reset = () => setLoading(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function handleSignIn() {
    setErrorCode(null);
    setStartFailed(false);
    setLoading(true);
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    const { error } = await signInWithAuthentik(next, locale);
    if (error) {
      setStartFailed(true);
      setLoading(false);
    }
  }

  const error = startFailed
    ? t(locale, "auth.error.startFailed")
    : errorCode
      ? signInErrorMessage(locale, errorCode)
      : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold text-slate-900">{t(locale, "app.name")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t(locale, "auth.login.title")}</p>
        </div>
        <div className="card space-y-4">
          {error && (
            <div role="alert" className="rounded-xl bg-negative-50 px-3 py-2 text-sm text-negative-700">
              {error}
            </div>
          )}
          <button type="button" onClick={handleSignIn} disabled={loading} className="btn-primary w-full">
            {loading ? t(locale, "auth.login.submitting") : t(locale, "auth.login.submit")}
          </button>
          <p className="text-center text-xs text-slate-400">{t(locale, "auth.login.hint")}</p>
        </div>
        <div className="mt-4">
          <LocaleToggle locale={locale} onChange={setLocale} />
        </div>
      </div>
    </div>
  );
}
