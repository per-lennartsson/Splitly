import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth } from "better-auth/plugins";
import { HOST_COOKIE_PREFIX, usesHostCookies } from "@/lib/auth-cookie";
import { prisma } from "@/lib/prisma";
import { LOCALE_COOKIE, preferredLocale } from "@/lib/i18n/preferred-locale";

// Login is delegated entirely to Authentik (OIDC). This app stores no passwords.
//
// Env (see .env.example):
//   BETTER_AUTH_URL / BETTER_AUTH_SECRET  read by Better Auth itself
//   AUTHENTIK_ISSUER                      https://<authentik>/application/o/<slug>/
//   AUTHENTIK_CLIENT_ID / _CLIENT_SECRET  from the Authentik provider
//
// The OAuth callback is <BETTER_AUTH_URL>/api/auth/callback/authentik, which
// must be registered as a redirect URI on the Authentik provider.
const issuer = process.env.AUTHENTIK_ISSUER?.replace(/\/?$/, "/");

/** Guests (isPlaceholder) are bookkeeping rows, never login accounts. */
async function refusePlaceholder(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isPlaceholder: true } });
  if (user?.isPlaceholder) {
    throw new APIError("FORBIDDEN", { code: "guest_account", message: "Guests cannot sign in" });
  }
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // Let Prisma's @default(cuid()) generate ids, matching the existing users.
  advanced: {
    database: { generateId: false },
    // Behind Cloudflare Tunnel; used to key rate limiting per visitor.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    // __Host- cookies over https. useSecureCookies only controls the "__Secure-"
    // name prefix Better Auth would put in front of ours (which would cancel
    // __Host-); the cookies stay Secure through defaultCookieAttributes.
    ...(usesHostCookies()
      ? { useSecureCookies: false, cookiePrefix: HOST_COOKIE_PREFIX, defaultCookieAttributes: { secure: true } }
      : {}),
  },
  user: {
    additionalFields: {
      // input: false keeps these out of reach of every auth endpoint. Locale is
      // changed through /api/account instead.
      locale: { type: "string", required: false, defaultValue: "en", input: false },
      isPlaceholder: { type: "boolean", required: false, defaultValue: false, input: false, returned: false },
    },
    // Runs before creating a user, linking an account and on every repeat
    // sign-in. Better Auth's own email_verified check only covers linking.
    validateUserInfo: ({ user }) => {
      if (user.emailVerified !== true) return { error: "email_not_verified" };
    },
  },
  account: {
    accountLinking: {
      // Existing users are matched to their Authentik login by email. Authentik
      // is deliberately not a "trusted provider": linking then requires a
      // verified email on both sides.
      enabled: true,
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  databaseHooks: {
    user: {
      create: {
        // A new user starts in the language they saw on the login page.
        before: async (user, context) => ({
          data: {
            ...user,
            locale: preferredLocale(
              context?.getCookie(LOCALE_COOKIE),
              context?.headers?.get("accept-language")
            ),
          },
        }),
      },
    },
    account: { create: { before: async (account) => refusePlaceholder(account.userId) } },
    session: { create: { before: async (session) => refusePlaceholder(session.userId) } },
  },
  hooks: {
    // Only the redirect flow is used; refuse sign-in with a client-supplied ID token.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/social" && ctx.body?.idToken) {
        throw new APIError("BAD_REQUEST", { message: "ID token sign-in is not supported" });
      }
    }),
  },
  // Endpoints the app has no use for.
  disabledPaths: [
    "/update-user",
    "/link-social",
    "/unlink-account",
    // These hand out or use the stored Authentik tokens.
    "/get-access-token",
    "/refresh-token",
    "/account-info",
  ],
  // Failed sign-ins land on the login page with ?error=<code>.
  onAPIError: { errorURL: "/login" },
  plugins: [
    genericOAuth({
      // No provider without an issuer (e.g. during `next build`).
      config: !issuer ? [] : [
        {
          providerId: "authentik",
          clientId: process.env.AUTHENTIK_CLIENT_ID ?? "",
          clientSecret: process.env.AUTHENTIK_CLIENT_SECRET ?? "",
          discoveryUrl: `${issuer}.well-known/openid-configuration`,
          scopes: ["openid", "profile", "email"],
          pkce: true,
          // "Log out" ends the Splitly session only and returns to /login.
          disableProviderLogout: true,
          mapProfileToUser: (profile) => {
            const name = typeof profile.name === "string" ? profile.name.trim() : "";
            const fallback = String(profile.email ?? "").split("@")[0];
            return { name: (name || fallback).slice(0, 100) };
          },
        },
      ],
    }),
  ],
});
