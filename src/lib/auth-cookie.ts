// Shared by auth.ts and the Edge middleware: no Node or database imports here.

/**
 * Over https every auth cookie gets the __Host- prefix, so another app on a
 * sibling subdomain cannot plant or overwrite one. Plain http (local
 * development) keeps Better Auth's default names.
 */
export function usesHostCookies(): boolean {
  return process.env.BETTER_AUTH_URL?.startsWith("https://") ?? false;
}

export const HOST_COOKIE_PREFIX = "__Host-better-auth";
export const HOST_SESSION_COOKIE = `${HOST_COOKIE_PREFIX}.session_token`;
