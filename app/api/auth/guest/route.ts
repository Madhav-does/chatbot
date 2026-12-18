import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { GUEST_EMAIL_DOMAIN } from "@/lib/auth/guest";
import { checkMemoryBucket } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";

export async function POST(request: Request) {
  if (!getSupabasePublicConfig().isConfigured) {
    return NextResponse.json(
      { error: "Candidate AI backend is not configured yet." },
      { status: 503 }
    );
  }

  const clientIp = extractClientIp(request.headers);
  const bucket = checkMemoryBucket(`guest-create:${clientIp}`, 12);
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: "Too many guest sessions started from this device. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(bucket.retryAfterSeconds) },
      }
    );
  }

  try {
    const admin = getAdminSupabaseClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Guest Mode requires server admin configuration." },
        { status: 503 }
      );
    }
    const guestUuid = crypto.randomUUID();
    const guestEmail = `guest.${guestUuid}${GUEST_EMAIL_DOMAIN}`;
    const guestPassword = crypto.randomBytes(24).toString("hex");

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: guestEmail,
      password: guestPassword,
      email_confirm: true,
      user_metadata: {
        is_guest: true,
        guest_created_at: new Date().toISOString(),
      },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: "Could not start Guest Mode right now. Please try email login or retry shortly." },
        { status: 500 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data: signedIn, error: signInErr } =
      await supabase.auth.signInWithPassword({
        email: guestEmail,
        password: guestPassword,
      });

    if (signInErr || !signedIn.user) {
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
      return NextResponse.json(
        { error: "Could not open Guest session. Please try again." },
        { status: 500 }
      );
    }

    await ensureUserRecords(admin, signedIn.user);
    const { error: consentErr } = await admin
      .from("user_settings")
      .upsert(
        {
          user_id: signedIn.user.id,
          dpdp_consent_accepted: true,
          dpdp_consent_accepted_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    if (consentErr) {
      await admin.auth.admin.deleteUser(signedIn.user.id).catch(() => {});
      return NextResponse.json(
        { error: "Could not initialize temporary Guest settings. Please retry." },
        { status: 500 }
      );
    }

    // Do not leak the internal @guest.candidateai.local identifier into Candidate Profile
    await admin
      .from("candidate_profiles")
      .update({ email: "" })
      .eq("user_id", signedIn.user.id);

    return NextResponse.json({
      ok: true,
      isGuest: true,
      userId: signedIn.user.id,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not start Guest Mode right now. Please try again." },
      { status: 500 }
    );
  }
}
