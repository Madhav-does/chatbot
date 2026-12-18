import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { enforceRateLimit, RateLimitError } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";
import { checkDailyChatEntitlement } from "@/lib/entitlements";
import { isGuestUser } from "@/lib/auth/guest";
import { AIProviderError, type AIUsage } from "@/lib/ai/provider";
import { captureServerError } from "@/lib/observability/error-tracking";
import type { LanguageCode, OrchestratorModule } from "@/lib/constants";

export type AuthorizedContext = {
  supabase: SupabaseClient;
  user: User;
  language: LanguageCode;
  planTier: "guest" | "free" | "pro";
  isGuest: boolean;
};

export async function requireAuthorizedAiUser(
  request: Request
): Promise<{ ctx: AuthorizedContext } | { errorResponse: NextResponse }> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      ),
    };
  }

  await ensureUserRecords(supabase, user);

  const { data: settings } = await supabase
    .from("user_settings")
    .select("dpdp_consent_accepted, preferred_language, plan_tier")
    .eq("user_id", user.id)
    .single();

  const isGuest = isGuestUser(user);

  if (!settings?.dpdp_consent_accepted && !isGuest) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            "Please accept the DPDP privacy consent screen before using AI features.",
        },
        { status: 403 }
      ),
    };
  }

  try {
    await enforceRateLimit(user.id, extractClientIp(request.headers));
  } catch (err) {
    if (err instanceof RateLimitError) {
      return {
        errorResponse: NextResponse.json(
          { error: err.message },
          {
            status: 429,
            headers: { "Retry-After": String(err.retryAfterSeconds) },
          }
        ),
      };
    }
    throw err;
  }

  const entitlement = await checkDailyChatEntitlement(
    supabase,
    user.id,
    isGuestUser(user)
  );
  if (!entitlement.allowed) {
    const now = new Date();
    const nextUtcMidnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1
    );
    const retryAfterSeconds = Math.max(
      60,
      Math.ceil((nextUtcMidnight - now.getTime()) / 1000)
    );
    return {
      errorResponse: NextResponse.json(
        { error: entitlement.reason ?? "Daily AI limit reached." },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfterSeconds) },
        }
      ),
    };
  }

  return {
    ctx: {
      supabase,
      user,
      language: (settings?.preferred_language || "en") as LanguageCode,
      planTier: entitlement.plan,
      isGuest: isGuestUser(user),
    },
  };
}

export async function logAiUsage(
  supabase: SupabaseClient,
  userId: string,
  module: OrchestratorModule,
  usage: AIUsage
): Promise<void> {
  await supabase.from("ai_usage_logs").insert({
    user_id: userId,
    module,
    model: usage.model,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    total_tokens: usage.totalTokens,
  });
}

export function sanitizeUserFacingError(
  err: unknown,
  fallbackMessage: string
): string {
  if (err instanceof AIProviderError || err instanceof RateLimitError) {
    return err.message;
  }
  if (err instanceof Error) {
    const msg = err.message.trim();
    if (
      !msg ||
      msg.startsWith("[") ||
      msg.startsWith("{") ||
      /postgres|supabase|pgrst|violates|relation|column|constraint|syntax error|jwt/i.test(
        msg
      )
    ) {
      return fallbackMessage;
    }
    return msg;
  }
  return fallbackMessage;
}

export function handleApiError(err: unknown, fallbackMessage: string): NextResponse {
  if (err instanceof AIProviderError) {
    const statusMap: Record<AIProviderError["code"], number> = {
      MISSING_API_KEY: 503,
      QUOTA_EXCEEDED: 429,
      SAFETY_BLOCKED: 422,
      TIMEOUT: 504,
      INVALID_JSON_OUTPUT: 502,
      UPSTREAM_ERROR: 502,
    };
    const status = statusMap[err.code] ?? 502;
    return NextResponse.json({ error: err.message, code: err.code }, { status });
  }
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      { error: err.message },
      {
        status: 429,
        headers: { "Retry-After": String(err.retryAfterSeconds) },
      }
    );
  }
  captureServerError("api.route", err);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
