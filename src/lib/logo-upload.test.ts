import { describe, expect, it } from "vitest";
import { logoPath, validateLogo } from "./logo-upload";
describe("logo upload validation", () => {
  it.each(["image/png", "image/jpeg", "image/webp"])("accepts %s logos", type => {
    expect(validateLogo({ type, size: 100 })).toBeNull();
  });
  it("rejects SVG and non-image files", () => {
    expect(validateLogo({ type: "image/svg+xml", size: 100 })).not.toBeNull();
    expect(validateLogo({ type: "application/pdf", size: 100 })).not.toBeNull();
  });
  it("limits uploads to 5 MB and excludes empty files", () => {
    expect(validateLogo({ type: "image/png", size: 5 * 1024 * 1024 })).toBeNull();
    expect(validateLogo({ type: "image/png", size: 5 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(validateLogo({ type: "image/png", size: 0 })).not.toBeNull();
  });
  it("creates unique paths confined to the supplied organization", () => {
    const org = "00000000-0000-4000-8000-000000000001";
    const path = logoPath(org, "image/png");
    expect(path).toMatch(new RegExp(`^${org}/[a-f0-9-]{36}\\.png$`));
    expect(logoPath(org, "image/png")).not.toBe(path);
    expect(() => logoPath("../other", "image/png")).toThrow();
  });
});