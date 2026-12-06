import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FREE_DAILY_AI_MESSAGES, PRO_DAILY_AI_MESSAGES } from "@/lib/constants";

export type EntitlementStatus = {
  allowed: boolean;
  plan: "free" | "pro";
  usedToday: number;
  dailyLimit: number;
  reason?: string;
};

export async function checkDailyChatEntitlement(
  supabase: SupabaseClient,
  userId: string
): Promise<EntitlementStatus> {
  const { data: settings } = await supabase
    .from("user_settings")
    .select("plan_tier")
    .eq("user_id", userId)
    .maybeSingle();

  const plan: "free" | "pro" = settings?.plan_tier === "pro" ? "pro" : "free";
  const dailyLimit = plan === "pro" ? PRO_DAILY_AI_MESSAGES : FREE_DAILY_AI_MESSAGES;

  const today = new Date().toISOString().slice(0, 10);
  const { count } = await supabase
    .from("ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("usage_date", today);

  const usedToday = count ?? 0;

  if (usedToday >= dailyLimit) {
    return {
      allowed: false,
      plan,
      usedToday,
      dailyLimit,
      reason: `You reached your daily limit of ${dailyLimit} AI messages on the ${plan.toUpperCase()} plan. You can test the Pro tier in Settings (Test Mode) or come back tomorrow.`,
    };
  }

  return {
    allowed: true,
    plan,
    usedToday,
    dailyLimit,
  };
}
