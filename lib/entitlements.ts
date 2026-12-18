import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FREE_DAILY_AI_MESSAGES,
  GUEST_DAILY_AI_MESSAGES,
  PRO_DAILY_AI_MESSAGES,
} from "@/lib/constants";

export type EntitlementStatus = {
  allowed: boolean;
  plan: "guest" | "free" | "pro";
  usedToday: number;
  dailyLimit: number;
  reason?: string;
};

export async function checkDailyChatEntitlement(
  supabase: SupabaseClient,
  userId: string,
  isGuest = false
): Promise<EntitlementStatus> {
  const { data: settings } = await supabase
    .from("user_settings")
    .select("plan_tier")
    .eq("user_id", userId)
    .maybeSingle();

  const plan: "guest" | "free" | "pro" = isGuest
    ? "guest"
    : settings?.plan_tier === "pro"
    ? "pro"
    : "free";
  const dailyLimit =
    plan === "guest"
      ? GUEST_DAILY_AI_MESSAGES
      : plan === "pro"
      ? PRO_DAILY_AI_MESSAGES
      : FREE_DAILY_AI_MESSAGES;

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
      reason:
        plan === "guest"
          ? `You reached the temporary Guest limit (${dailyLimit} AI messages today). Create a free Email Account to keep your chats and get ${FREE_DAILY_AI_MESSAGES} messages/day.`
          : `You reached your daily limit of ${dailyLimit} AI messages on the ${plan.toUpperCase()} plan. You can test the Pro tier in Settings (Test Mode) or come back tomorrow.`,
    };
  }

  return {
    allowed: true,
    plan,
    usedToday,
    dailyLimit,
  };
}
