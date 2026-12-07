import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, middleware } from "@/middleware";

const APP = "https://splitly.example.com";
// What the standalone server sees behind the tunnel.
const INTERNAL = "http://0.0.0.0:3000";

function run(path: string, method = "GET", headers: Record<string, string> = {}) {
  return middleware(new NextRequest(`${INTERNAL}${path}`, { method, headers }));
}
const passed = (res: Response) => res.headers.get("x-middleware-next") === "1";

afterEach(() => vi.unstubAllEnvs());

describe("API origin check", () => {
  const writes = ["POST", "PUT", "PATCH", "DELETE"];
  const paths = ["/api/account", "/api/claim/abc", "/api/households", "/api/households/1/expenses"];

  it("matches all of /api", () => {
    expect(config.matcher).toContain("/api/:path*");
  });

  it("lets the app's own origin write", () => {
    vi.stubEnv("BETTER_AUTH_URL", `${APP}/`);
    for (const path of paths) {
      for (const method of writes) {
        expect(passed(run(path, method, { origin: APP }))).toBe(true);
        expect(passed(run(path, method, { "sec-fetch-site": "same-origin" }))).toBe(true);
      }
    }
  });

  it("refuses everything else", async () => {
    vi.stubEnv("BETTER_AUTH_URL", APP);
    const refused: Record<string, string>[] = [
      {},
      { origin: "https://other.example.com" },
      { origin: "https://splitly.example.com.evil.test" },
      { origin: "http://splitly.example.com" },
      { origin: "https://splitly.example.com:8443" },
      { origin: "null" },
      { origin: INTERNAL },
      { origin: "https://other.example.com", "sec-fetch-site": "same-origin" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "none" },
      { origin: "https://other.example.com", "content-type": "text/plain" },
    ];
    for (const path of paths) {
      for (const method of writes) {
        for (const headers of refused) {
          const res = run(path, method, headers);
          expect(res.status).toBe(403);
          expect(await res.json()).toEqual({ error: "Cross-origin request refused" });
        }
      }
    }
  });

  it("fails closed without BETTER_AUTH_URL", () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(run("/api/account", "PATCH", { origin: INTERNAL }).status).toBe(403);
  });

  it("leaves reads and Better Auth's own endpoints alone", () => {
    vi.stubEnv("BETTER_AUTH_URL", APP);
    for (const method of ["GET", "HEAD", "OPTIONS"]) expect(passed(run("/api/households", method))).toBe(true);
    expect(passed(run("/api/auth/sign-out", "POST"))).toBe(true);
    expect(run("/api/authx", "POST").status).toBe(403);
  });
});

describe("login redirect", () => {
  it("goes to the public https URL, keeping the page in ?next=", () => {
    vi.stubEnv("BETTER_AUTH_URL", APP);
    const res = run("/households/1/expenses?month=2026-01");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      `${APP}/login?next=${encodeURIComponent("/households/1/expenses?month=2026-01")}`
    );
  });

  it("only accepts the __Host- session cookie over https", () => {
    vi.stubEnv("BETTER_AUTH_URL", APP);
    expect(passed(run("/account", "GET", { cookie: "__Host-better-auth.session_token=a.b" }))).toBe(true);
    expect(run("/account", "GET", { cookie: "better-auth.session_token=a.b" }).status).toBe(307);
    expect(run("/account", "GET", { cookie: "__Secure-better-auth.session_token=a.b" }).status).toBe(307);
  });

  it("uses the default cookie name over http", () => {
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    expect(passed(run("/account", "GET", { cookie: "better-auth.session_token=a.b" }))).toBe(true);
    expect(run("/account").headers.get("location")).toBe("http://localhost:3000/login?next=%2Faccount");
  });
});
