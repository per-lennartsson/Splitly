import { createHmac, randomUUID } from "crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

// The real auth instance; point it at a closed port so no discovery leaves the machine.
vi.hoisted(() => {
  process.env.AUTHENTIK_ISSUER = "http://127.0.0.1:9/application/o/test/";
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  process.env.BETTER_AUTH_SECRET = "integration-test-secret-not-used-anywhere-else";
});

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cleanupTracked, createTestUser, trackUser, TEST_EMAIL_DOMAIN } from "@/test/integration/helpers";

/** Request headers carrying a signed Better Auth session cookie for `token`. */
function sessionHeaders(token: string): Headers {
  const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  return new Headers({ cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}` });
}

async function createGuest() {
  const guest = await prisma.user.create({
    data: { email: `guest-${randomUUID()}@${TEST_EMAIL_DOMAIN}`, name: "Guest", isPlaceholder: true },
  });
  trackUser(guest.id);
  return guest;
}

afterAll(cleanupTracked);

describe("auth rules", () => {
  it("never creates a session or linked account for a guest", async () => {
    const guest = await createGuest();
    const { internalAdapter } = await auth.$context;

    await expect(internalAdapter.createSession(guest.id)).rejects.toMatchObject({ body: { code: "guest_account" } });
    await expect(
      internalAdapter.linkAccount({ userId: guest.id, providerId: "authentik", accountId: randomUUID() })
    ).rejects.toMatchObject({ body: { code: "guest_account" } });

    expect(await prisma.session.count({ where: { userId: guest.id } })).toBe(0);
    expect(await prisma.account.count({ where: { userId: guest.id } })).toBe(0);
  });

  it("does not let a user set locale or isPlaceholder through auth endpoints", async () => {
    const user = await createTestUser();
    trackUser(user.id);
    const { internalAdapter } = await auth.$context;
    const session = await internalAdapter.createSession(user.id);
    const headers = sessionHeaders(session.token);

    // The cookie is accepted, so the rejections below are about the fields.
    expect((await auth.api.getSession({ headers }))?.user.id).toBe(user.id);

    // The HTTP route is disabled...
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/update-user", {
        method: "POST",
        headers: new Headers([...headers, ["content-type", "application/json"], ["origin", "http://localhost:3000"]]),
        body: JSON.stringify({ isPlaceholder: true }),
      })
    );
    expect(res.status).toBe(404);

    // ...and input: false rejects the fields even if it were enabled.
    for (const body of [{ isPlaceholder: true }, { locale: "sv" }]) {
      await expect(auth.api.updateUser({ headers, body: body as never })).rejects.toMatchObject({
        body: { code: "FIELD_NOT_ALLOWED" },
      });
    }

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect([stored.isPlaceholder, stored.locale]).toEqual([false, "en"]);
  });

  it("rejects a session cookie that was not signed by the server", async () => {
    const forged = new Headers({ cookie: "better-auth.session_token=forged.signature" });
    expect(await auth.api.getSession({ headers: forged })).toBeNull();
  });
});
