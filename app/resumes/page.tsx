import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { DpdpConsentGate } from "@/components/DpdpConsentGate";
import { ResumesWorkspace } from "@/components/ResumesWorkspace";
import { SetupNotice } from "@/components/SetupNotice";
import { STORAGE_BUCKET } from "@/lib/constants";
import { getAuthPageContext } from "@/lib/server/auth-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ProfileProposal, ResumeRecord } from "@/lib/types/domain";

async function ResumesContent() {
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
  const [resumesRes, proposalsRes] = await Promise.all([
    supabase
      .from("resumes")
      .select("*")
      .eq("user_id", ctx.user.id)
      .order("is_master", { ascending: false })
      .order("updated_at", { ascending: false }),
    supabase
      .from("profile_change_proposals")
      .select("*")
      .eq("user_id", ctx.user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);

  const resumesWithUrls = await Promise.all(
    ((resumesRes.data ?? []) as Array<ResumeRecord & { source_file_path?: string }>).map(
      async (r) => {
        if (!r.source_file_path) return { ...r, source_file_url: null };
        const { data: signed } = await supabase.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(r.source_file_path, 3600);
        return { ...r, source_file_url: signed?.signedUrl ?? null };
      }
    )
  );

  return (
    <AppShell
      planTier={ctx.settings.plan_tier}
      userLabel={ctx.user.email || ctx.user.phone || undefined}
    >
      <ResumesWorkspace
        initialResumes={resumesWithUrls}
        initialProposals={(proposalsRes.data ?? []) as ProfileProposal[]}
      />
    </AppShell>
  );
}

export default function ResumesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading resumes...
        </div>
      }
    >
      <ResumesContent />
    </Suspense>
  );
}
