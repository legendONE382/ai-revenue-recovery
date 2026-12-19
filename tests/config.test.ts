import { describe, expect, it } from "vitest";
import { configChecks, missingRequired } from "@/lib/env";

describe("deployment configuration checks", () => {
  it("marks required and optional features distinctly", () => {
    const checks = configChecks();
    const required = checks.filter((c) => c.required).map((c) => c.key);
    expect(required).toEqual(expect.arrayContaining(["DATABASE_URL", "APP_URL", "TOKEN_ENCRYPTION_KEY", "CRON_SECRET"]));
    expect(checks.find((c) => c.key === "AI")?.required).toBe(false);
    expect(checks.find((c) => c.key === "GOOGLE_CLIENT_ID")?.required).toBe(false);
    expect(checks.every((c) => typeof c.hint === "string" && c.hint.length > 0)).toBe(true);
  });

  it("flags every missing required key", () => {
    const keys = ["DATABASE_URL", "APP_URL", "TOKEN_ENCRYPTION_KEY", "CRON_SECRET"] as const;
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
    try {
      expect(missingRequired()).toEqual(expect.arrayContaining([...keys]));
    } finally {
      for (const k of keys) if (saved[k] !== undefined) process.env[k] = saved[k];
    }
  });
});
