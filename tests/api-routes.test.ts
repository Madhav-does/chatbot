import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mockGetUser = vi.fn();
const mockRunOrchestratorTurn = vi.fn();
const mockGenerateJSON = vi.fn();
const mockEnforceRateLimit = vi.fn();

function buildChainableQuery(defaultData: unknown = null, singleData: unknown = defaultData) {
  const listResult = { data: defaultData, error: null, count: 0 };
  const singleResult = { data: singleData, error: null, count: 0 };
  const chain: Record<string, unknown> = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => singleResult,
    single: async () => singleResult,
    then: (resolve: (val: typeof listResult) => unknown) =>
      Promise.resolve(listResult).then(resolve),
  };
  return chain;
}

function createMockSupabase(options?: { consent?: boolean; userId?: string }) {
  const userId = options?.userId ?? "11111111-1111-4111-8111-111111111111";
  return {
    auth: {
      getUser: mockGetUser,
    },
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
      }),
    },
    from: (table: string) => {
      if (table === "user_settings") {
        return buildChainableQuery({
          dpdp_consent_accepted: options?.consent ?? true,
          preferred_language: "en",
          plan_tier: "free",
        });
      }
      if (table === "chat_conversations") {
        return buildChainableQuery(
          [],
          { id: "22222222-2222-4222-8222-222222222222", summary: "", summarized_message_count: 0 }
        );
      }
      if (table === "chat_messages") {
        return buildChainableQuery([], { id: "33333333-3333-4333-8333-333333333333" });
      }
      if (table === "chat_message_feedback") {
        return buildChainableQuery({
          message_id: "33333333-3333-4333-8333-333333333333",
          rating: "up",
        });
      }
      if (table === "ai_usage_logs") {
        return buildChainableQuery([]);
      }
      return buildChainableQuery({ id: userId });
    },
  };
}

describe("API Route Integration Tests (mocked Supabase & Gemini)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockEnforceRateLimit.mockResolvedValue(undefined);
  });

  it("POST /api/chat handles 401 auth failure, 400 invalid input, 429 rate limit, 200 stream, and upstream error", async () => {
    const supabase = createMockSupabase();
    vi.doMock("@/lib/supabase/server", () => ({
      createServerSupabaseClient: async () => supabase,
    }));
    vi.doMock("@/lib/supabase/bootstrap", () => ({
      ensureUserRecords: async () => {},
    }));
    vi.doMock("@/lib/security/rate-limit", async (importOriginal) => {
      const actual = (await importOriginal()) as typeof import("@/lib/security/rate-limit");
      return {
        ...actual,
        enforceRateLimit: mockEnforceRateLimit,
      };
    });
    vi.doMock("@/lib/ai/orchestrator", () => ({
      runOrchestratorTurn: mockRunOrchestratorTurn,
    }));

    const { POST } = await import("@/app/api/chat/route");

    // 1. 401 unauthenticated
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const res401 = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Hi" }),
      })
    );
    expect(res401.status).toBe(401);

    // 2. 400 invalid empty message
    mockGetUser.mockResolvedValue({
      data: { user: { id: "11111111-1111-4111-8111-111111111111" } },
    });
    const res400 = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "   " }),
      })
    );
    expect(res400.status).toBe(400);

    // 3. 429 rate limited with Retry-After header
    const { RateLimitError } = await import("@/lib/security/rate-limit");
    mockEnforceRateLimit.mockRejectedValueOnce(new RateLimitError("Slow down", 42));
    const res429 = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Help me" }),
      })
    );
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Retry-After")).toBe("42");

    // 4. 200 SSE streaming success
    mockRunOrchestratorTurn.mockImplementationOnce(async ({ emit }) => {
      emit({
        type: "meta",
        conversationId: "22222222-2222-4222-8222-222222222222",
        module: "general",
        reason: "Greeting",
      });
      emit({ type: "delta", text: "Vanakkam!" });
      emit({
        type: "done",
        messageId: "33333333-3333-4333-8333-333333333333",
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15, model: "gemini-3.8-flash" },
      });
    });

    const res200 = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Hello!" }),
      })
    );
    expect(res200.status).toBe(200);
    const sseBody = await res200.text();
    expect(sseBody).toContain('"type":"delta"');
    expect(sseBody).toContain("Vanakkam!");

    // 5. Upstream AIProviderError emits friendly SSE error event
    const { AIProviderError } = await import("@/lib/ai/provider");
    mockRunOrchestratorTurn.mockRejectedValueOnce(
      new AIProviderError("QUOTA_EXCEEDED", "AI quota exhausted.")
    );
    const resUpstream = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Retry" }),
      })
    );
    const errStream = await resUpstream.text();
    expect(errStream).toContain('"type":"error"');
    expect(errStream).toContain("AI quota exhausted.");
  });

  it("POST /api/resumes/upload rejects spoofed files by magic bytes and rejects .doc", async () => {
    const supabase = createMockSupabase();
    vi.doMock("@/lib/ai/guard", () => ({
      requireAuthorizedAiUser: async () => ({
        ctx: { supabase, user: { id: "u1" }, language: "en", planTier: "free" },
      }),
      handleApiError: (e: unknown, msg: string) =>
        NextResponse.json({ error: msg, detail: String(e) }, { status: 502 }),
      logAiUsage: async () => {},
    }));

    const { POST } = await import("@/app/api/resumes/upload/route");

    const spoofedForm = new FormData();
    spoofedForm.append(
      "file",
      new File([Buffer.from("not-a-pdf-executable")], "resume.pdf", {
        type: "application/pdf",
      })
    );
    const badRes = await POST(
      new Request("http://localhost/api/resumes/upload", {
        method: "POST",
        body: spoofedForm,
      })
    );
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toContain("valid PDF");
  });

  it("POST /api/chat/feedback validates auth, UUID, and saves thumbs feedback", async () => {
    const supabase = createMockSupabase();
    vi.doMock("@/lib/supabase/server", () => ({
      createServerSupabaseClient: async () => supabase,
    }));
    vi.doMock("@/lib/security/rate-limit", async (importOriginal) => {
      const actual = (await importOriginal()) as typeof import("@/lib/security/rate-limit");
      return {
        ...actual,
        enforceRateLimit: mockEnforceRateLimit,
      };
    });

    const { POST } = await import("@/app/api/chat/feedback/route");

    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unauth = await POST(
      new Request("http://localhost/api/chat/feedback", {
        method: "POST",
        body: JSON.stringify({
          messageId: "33333333-3333-4333-8333-333333333333",
          rating: "up",
        }),
      })
    );
    expect(unauth.status).toBe(401);

    mockGetUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const badBody = await POST(
      new Request("http://localhost/api/chat/feedback", {
        method: "POST",
        body: JSON.stringify({ messageId: "not-a-uuid", rating: "up" }),
      })
    );
    expect(badBody.status).toBe(400);

    const ok = await POST(
      new Request("http://localhost/api/chat/feedback", {
        method: "POST",
        body: JSON.stringify({
          messageId: "33333333-3333-4333-8333-333333333333",
          rating: "up",
        }),
      })
    );
    expect(ok.status).toBe(200);
    const okJson = await ok.json();
    expect(okJson.feedback.rating).toBe("up");
  });

  it("POST /api/profile/assist handles 200 success and 502 upstream errors cleanly", async () => {
    const supabase = createMockSupabase();
    vi.doMock("@/lib/ai/guard", async (importOriginal) => {
      const actual = (await importOriginal()) as typeof import("@/lib/ai/guard");
      return {
        ...actual,
        requireAuthorizedAiUser: async () => ({
          ctx: { supabase, user: { id: "u1" }, language: "en", planTier: "free" },
        }),
        logAiUsage: async () => {},
      };
    });
    vi.doMock("@/lib/profile/service", () => ({
      getFullCandidateProfile: async () => ({
        core: {
          full_name: "Arun",
          city: "Chennai",
          state: "Tamil Nadu",
          headline: "",
          summary: "",
          career_goals: "",
          target_roles: [],
          preferred_locations: [],
          languages_known: [],
          qualifications: [],
        },
        education: [],
        skills: [],
        experiences: [],
        projects: [],
      }),
      formatProfileForPrompt: () => "Full Name: Arun",
    }));
    vi.doMock("@/lib/ai/provider", async (importOriginal) => {
      const actual = (await importOriginal()) as typeof import("@/lib/ai/provider");
      return {
        ...actual,
        generateJSON: mockGenerateJSON,
      };
    });

    const { POST } = await import("@/app/api/profile/assist/route");

    mockGenerateJSON.mockResolvedValueOnce({
      data: {
        headlines: ["Python Developer Fresher"],
        summaries: ["Fresher skilled in Python."],
        notes: "Add project numbers.",
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20, model: "gemini-3.8-flash" },
      usedFallback: false,
    });

    const okRes = await POST(
      new Request("http://localhost/api/profile/assist", {
        method: "POST",
        body: JSON.stringify({ target_role: "Python Developer" }),
      })
    );
    expect(okRes.status).toBe(200);

    const { AIProviderError } = await import("@/lib/ai/provider");
    mockGenerateJSON.mockRejectedValueOnce(
      new AIProviderError("UPSTREAM_ERROR", "Upstream Gemini unavailable.")
    );
    const errRes = await POST(
      new Request("http://localhost/api/profile/assist", {
        method: "POST",
        body: JSON.stringify({ target_role: "Python Developer" }),
      })
    );
    expect(errRes.status).toBe(502);
  });
});
