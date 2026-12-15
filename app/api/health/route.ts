import { NextResponse, connection } from "next/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { isErrorTrackingEnabled } from "@/lib/observability/error-tracking";
import { logEvent } from "@/lib/observability/logger";

export async function GET() {
  await connection();
  const supabaseCfg = getSupabasePublicConfig();
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const geminiConfigured = geminiKey.length > 0 && geminiKey !== "your-gemini-api-key";
  const serviceRoleConfigured =
    (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "").length > 0;

  let supabaseReachable = false;
  if (supabaseCfg.isConfigured) {
    try {
      const res = await fetch(`${supabaseCfg.url}/auth/v1/health`, {
        headers: { apikey: supabaseCfg.anonKey },
        signal: AbortSignal.timeout(3_000),
        cache: "no-store",
      });
      supabaseReachable = res.ok;
    } catch {
      supabaseReachable = false;
    }
  }

  const ok = supabaseCfg.isConfigured && geminiConfigured && supabaseReachable;
  const status = ok ? "healthy" : "degraded";

  logEvent("info", "health.check", {
    status,
    supabaseConfigured: supabaseCfg.isConfigured,
    supabaseReachable,
    geminiConfigured,
  });

  return NextResponse.json(
    {
      ok,
      status,
      timestamp: new Date().toISOString(),
      checks: {
        supabaseConfigured: supabaseCfg.isConfigured,
        supabaseReachable,
        serviceRoleConfigured,
        geminiConfigured,
        primaryModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash",
        fallbackModel: process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash",
        errorTrackingEnabled: isErrorTrackingEnabled(),
      },
    },
    { status: ok ? 200 : 503 }
  );
}
