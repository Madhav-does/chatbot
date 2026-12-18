import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import {
  createGuestUpgradeToken,
  GUEST_UPGRADE_COOKIE,
  isGuestUser,
} from "@/lib/auth/guest";

export async function POST() {
  if (!getSupabasePublicConfig().isConfigured) {
    return NextResponse.json({ prepared: false }, { status: 503 });
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isGuestUser(user)) {
      return NextResponse.json({ prepared: false, isGuest: false });
    }

    const token = createGuestUpgradeToken(user.id);
    const response = NextResponse.json({ prepared: true, isGuest: true });
    response.cookies.set(GUEST_UPGRADE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 60,
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: "Could not prepare guest account upgrade." },
      { status: 500 }
    );
  }
}
