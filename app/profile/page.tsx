import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { DpdpConsentGate } from "@/components/DpdpConsentGate";
import { ProfileEditor } from "@/components/ProfileEditor";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthPageContext } from "@/lib/server/auth-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getFullCandidateProfile } from "@/lib/profile/service";
import type { ProfileProposal } from "@/lib/types/domain";

async function ProfileContent() {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) return <SetupNotice />;
  if (!ctx.user) redirect("/login");

  if (!ctx.settings.dpdp_consent_accepted) {
    return (
      <AppShell
        planTier={ctx.settings.plan_tier}
        userLabel={ctx.user.email || ctx.user.phone || undefined}
      >
        <DpdpConsentGate />
      </AppShell>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [profile, proposalsRes, resumesCountRes] = await Promise.all([
    getFullCandidateProfile(supabase, ctx.user.id),
    supabase
      .from("profile_change_proposals")
      .select("*")
      .eq("user_id", ctx.user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("resumes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.user.id),
  ]);

  return (
    <AppShell
      planTier={ctx.settings.plan_tier}
      userLabel={ctx.user.email || ctx.user.phone || undefined}
    >
      <ProfileEditor
        initialProfile={profile}
        initialPendingProposals={(proposalsRes.data ?? []) as ProfileProposal[]}
        resumeCount={resumesCountRes.count ?? 0}
      />
    </AppShell>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading profile...
        </div>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
