import { describe, expect, it, vi } from "vitest";
import { sanitizeLogMeta } from "@/lib/observability/logger";

describe("Phase 5 Observability & Health", () => {
  it("redacts sensitive keys, emails, and token strings from structured logs", () => {
    const cleaned = sanitizeLogMeta({
      userEmail: "fresher@example.com",
      prompt: "Secret resume text",
      detail: "Failed for user@gmail.com with key AIzaSyD12345678901234567890",
      status: 502,
    });

    expect(cleaned?.userEmail).toBe("[redacted]");
    expect(cleaned?.prompt).toBe("[redacted]");
    expect(cleaned?.detail).not.toContain("user@gmail.com");
    expect(cleaned?.detail).not.toContain("AIzaSyD1234567890");
    expect(cleaned?.detail).toContain("[redacted-email]");
    expect(cleaned?.detail).toContain("[redacted-secret]");
    expect(cleaned?.status).toBe(502);
  });

  it("returns structured /api/health status without leaking secrets", async () => {
    vi.resetModules();
    vi.doMock("next/server", async (importOriginal) => {
      const actual = (await importOriginal()) as typeof import("next/server");
      return {
        ...actual,
        connection: async () => {},
      };
    });
    vi.doMock("@/lib/supabase/config", () => ({
      getSupabasePublicConfig: () => ({
        url: "https://example.supabase.co",
        anonKey: "anon",
        isConfigured: false,
      }),
    }));

    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.status).toBe("degraded");
    expect(json.checks).toHaveProperty("errorTrackingEnabled");
    expect(JSON.stringify(json)).not.toContain("GEMINI_API_KEY");
  });
});
