import "server-only";
import { connection } from "next/server";
import type { User } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import type { UserSettings } from "@/lib/types/domain";

export type AuthPageContext =
  | { configured: false; user: null; settings: null }
  | { configured: true; user: null; settings: null }
  | { configured: true; user: User; settings: UserSettings };

export async function getAuthPageContext(): Promise<AuthPageContext> {
  await connection();
  const { isConfigured } = getSupabasePublicConfig();
  if (!isConfigured) {
    return { configured: false, user: null, settings: null };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { configured: true, user: null, settings: null };
  }

  await ensureUserRecords(supabase, user);

  const { data: settings } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", user.id)
    .single();

  return {
    configured: true,
    user,
    settings: (settings as UserSettings) ?? {
      user_id: user.id,
      dpdp_consent_accepted: false,
      dpdp_consent_accepted_at: null,
      preferred_language: "en",
      plan_tier: "free",
      plan_updated_at: new Date().toISOString(),
    },
  };
}
