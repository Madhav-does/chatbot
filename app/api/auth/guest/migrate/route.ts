import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import {
  GUEST_UPGRADE_COOKIE,
  isGuestUser,
  migrateGuestDataToTargetUser,
  verifyGuestUpgradeToken,
} from "@/lib/auth/guest";

export async function POST() {
  if (!getSupabasePublicConfig().isConfigured) {
    return NextResponse.json(
      { error: "Backend is not configured." },
      { status: 503 }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }
    if (isGuestUser(user)) {
      return NextResponse.json(
        { error: "Please verify your email or phone account first." },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(GUEST_UPGRADE_COOKIE)?.value;
    const guestUserId = verifyGuestUpgradeToken(token);

    if (!guestUserId) {
      const response = NextResponse.json({ migrated: false });
      response.cookies.delete(GUEST_UPGRADE_COOKIE);
      return response;
    }

    const admin = getAdminSupabaseClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Guest data migration is unavailable without server admin access." },
        { status: 503 }
      );
    }
    const stats = await migrateGuestDataToTargetUser(admin, guestUserId, user);

    const response = NextResponse.json(stats);
    response.cookies.delete(GUEST_UPGRADE_COOKIE);
    return response;
  } catch {
    return NextResponse.json(
      { error: "Signed in, though guest data migration had a partial issue." },
      { status: 500 }
    );
  }
}
