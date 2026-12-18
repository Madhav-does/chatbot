import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  GUEST_UPGRADE_COOKIE,
  isGuestUser,
  migrateGuestDataToTargetUser,
  verifyGuestUpgradeToken,
} from "@/lib/auth/guest";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") ? next : "/";

  if (code) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const cookieStore = await cookies();
        const upgradeToken = cookieStore.get(GUEST_UPGRADE_COOKIE)?.value;
        const guestUserId = verifyGuestUpgradeToken(upgradeToken);
        const redirectResponse = NextResponse.redirect(`${origin}${safeNext}`);

        if (guestUserId && data.user && !isGuestUser(data.user)) {
          const admin = getAdminSupabaseClient();
          if (admin) {
            await migrateGuestDataToTargetUser(
              admin,
              guestUserId,
              data.user
            ).catch(() => {});
          }
          redirectResponse.cookies.delete(GUEST_UPGRADE_COOKIE);
        }

        return redirectResponse;
      }
    } catch {
      // Fall through to login with error message
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
