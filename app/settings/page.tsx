import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { SetupNotice } from "@/components/SetupNotice";
import { SettingsView } from "@/components/SettingsView";
import { getAuthPageContext } from "@/lib/server/auth-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkDailyChatEntitlement } from "@/lib/entitlements";
import { isGuestUser } from "@/lib/auth/guest";

async function SettingsContent() {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) return <SetupNotice />;
  if (!ctx.user) redirect("/login");

  const supabase = await createServerSupabaseClient();
  const isGuest = isGuestUser(ctx.user);
  const entitlement = await checkDailyChatEntitlement(supabase, ctx.user.id, isGuest);
  const today = new Date().toISOString().slice(0, 10);

  const { data: usageRows } = await supabase
    .from("ai_usage_logs")
    .select("input_tokens, output_tokens, total_tokens")
    .eq("user_id", ctx.user.id)
    .eq("usage_date", today);

  const todayTokens = (usageRows ?? []).reduce(
    (acc, r) => ({
      inputTokens: acc.inputTokens + (r.input_tokens ?? 0),
      outputTokens: acc.outputTokens + (r.output_tokens ?? 0),
      totalTokens: acc.totalTokens + (r.total_tokens ?? 0),
    }),
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
  );

  return (
    <AppShell
      planTier={ctx.settings.plan_tier}
      userLabel={ctx.user.email || ctx.user.phone || undefined}
    >
      <SettingsView
        initialSettings={ctx.settings}
        initialEntitlement={entitlement}
        todayTokens={todayTokens}
        isGuest={isGuest}
      />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading settings...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
