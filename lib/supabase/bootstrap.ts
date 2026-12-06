import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export async function ensureUserRecords(supabase: SupabaseClient, user: User) {
  await supabase
    .from("user_settings")
    .upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });

  await supabase.from("candidate_profiles").upsert(
    {
      user_id: user.id,
      email: user.email ?? "",
      phone: user.phone ?? "",
    },
    { onConflict: "user_id", ignoreDuplicates: true }
  );
}
