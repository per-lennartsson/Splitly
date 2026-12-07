import { afterAll, describe, expect, it, vi } from "vitest";

// Same instance as production: an https BETTER_AUTH_URL.
vi.hoisted(() => {
  process.env.AUTHENTIK_ISSUER = "http://127.0.0.1:9/application/o/test/";
  process.env.BETTER_AUTH_URL = "https://splitly.example.com";
  process.env.BETTER_AUTH_SECRET = "integration-test-secret-not-used-anywhere-else";
});

import { auth } from "@/lib/auth";
import { HOST_SESSION_COOKIE } from "@/lib/auth-cookie";
import { cleanupTracked } from "@/test/integration/helpers";

afterAll(cleanupTracked);

describe("https cookies", () => {
  it("are __Host- prefixed and meet the prefix's requirements", async () => {
    const { authCookies, createAuthCookie } = await auth.$context;
    expect(authCookies.sessionToken.name).toBe(HOST_SESSION_COOKIE);

    for (const cookie of [authCookies.sessionToken, createAuthCookie("state")]) {
      expect(cookie.name.startsWith("__Host-")).toBe(true);
      expect(cookie.attributes).toMatchObject({ secure: true, path: "/", httpOnly: true, sameSite: "lax" });
      expect(cookie.attributes.domain).toBeUndefined();
    }
  });

  it("does not serve the token endpoints", async () => {
    for (const path of ["get-access-token", "refresh-token", "account-info"]) {
      for (const method of ["GET", "POST"]) {
        const res = await auth.handler(new Request(`https://splitly.example.com/api/auth/${path}`, { method }));
        expect(res.status).toBe(404);
      }
    }
  });
});
