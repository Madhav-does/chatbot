import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { DpdpConsentGate } from "@/components/DpdpConsentGate";
import { SetupNotice } from "@/components/SetupNotice";
import { SUPPORTED_LANGUAGES } from "@/lib/constants";
import { isGuestUser } from "@/lib/auth/guest";
import { getAuthPageContext } from "@/lib/server/auth-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  ChatConversation,
  ChatMessage,
  ChatWidget,
  ProfileProposal,
} from "@/lib/types/domain";

async function HomeContent() {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) return <SetupNotice />;
  if (!ctx.user) redirect("/login");

  if (!ctx.settings.dpdp_consent_accepted && !isGuestUser(ctx.user)) {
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
  const { data: conversations } = await supabase
    .from("chat_conversations")
    .select("*")
    .eq("user_id", ctx.user.id)
    .order("updated_at", { ascending: false })
    .limit(25);

  const convList = (conversations ?? []) as ChatConversation[];
  const initialConversationId = convList[0]?.id ?? null;

  let initialMessages: Array<{
    id: string;
    role: "user" | "assistant" | "system";
    module: string;
    content: string;
    widgets?: ChatWidget[];
    feedback?: "up" | "down" | null;
  }> = [];
  let initialProposals: ProfileProposal[] = [];

  if (initialConversationId) {
    const [msgRes, propRes] = await Promise.all([
      supabase
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", initialConversationId)
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("profile_change_proposals")
        .select("*")
        .eq("conversation_id", initialConversationId)
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: false }),
    ]);

    const rawMsgs = (msgRes.data ?? []) as ChatMessage[];
    const feedbackMap = new Map<string, "up" | "down">();
    if (rawMsgs.length > 0) {
      const { data: fbRows } = await supabase
        .from("chat_message_feedback")
        .select("message_id, rating")
        .eq("user_id", ctx.user.id)
        .in(
          "message_id",
          rawMsgs.map((m) => m.id)
        );
      for (const row of fbRows ?? []) {
        if (row.rating === "up" || row.rating === "down") {
          feedbackMap.set(row.message_id as string, row.rating);
        }
      }
    }

    initialMessages = rawMsgs.map((m) => ({
      id: m.id,
      role: m.role,
      module: m.module,
      content: m.content,
      widgets: Array.isArray(m.metadata?.widgets)
        ? (m.metadata.widgets as ChatWidget[])
        : undefined,
      feedback: feedbackMap.get(m.id) ?? null,
    }));
    initialProposals = (propRes.data ?? []) as ProfileProposal[];
  }

  const langObj = SUPPORTED_LANGUAGES.find(
    (l) => l.code === ctx.settings.preferred_language
  );

  const isGuest = isGuestUser(ctx.user);

  return (
    <AppShell
      planTier={ctx.settings.plan_tier}
      userLabel={ctx.user.email || ctx.user.phone || undefined}
      isGuest={isGuest}
    >
      <ChatWorkspace
        initialConversations={convList}
        initialMessages={initialMessages}
        initialProposals={initialProposals}
        initialConversationId={initialConversationId}
        preferredLanguageLabel={langObj?.label ?? "English"}
        isGuest={isGuest}
      />
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading Candidate AI...
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
