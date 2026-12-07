import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths, with their query", () => {
    expect(safeNextPath("/claim/abc_-123")).toBe("/claim/abc_-123");
    expect(safeNextPath("/households/join?code=ABC")).toBe("/households/join?code=ABC");
  });

  it("falls back for anything that could leave the site", () => {
    for (const raw of [null, undefined, "", "https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "claim/x"]) {
      expect(safeNextPath(raw)).toBe("/households");
    }
  });
});
