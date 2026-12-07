/**
 * Returns `raw` if it is a same-site path (e.g. "/claim/abc"), else `fallback`.
 * Rejects absolute and protocol-relative URLs ("//evil.com", "/\\evil.com") to avoid open redirects.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/households"): string {
  // Browsers drop tabs/newlines and read "\\" as "/", so "/\t/evil.com" would leave the site.
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}
