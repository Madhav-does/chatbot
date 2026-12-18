import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { sanitizeUserFacingError } from "@/lib/ai/guard";
import { getFullCandidateProfile } from "@/lib/profile/service";
import { ProfileCoreUpdateSchema } from "@/lib/types/domain";

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    await ensureUserRecords(supabase, user);

    const [profile, proposalsRes] = await Promise.all([
      getFullCandidateProfile(supabase, user.id),
      supabase
        .from("profile_change_proposals")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

    return NextResponse.json({
      profile,
      pendingProposals: proposalsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeUserFacingError(err, "Could not load your profile.") },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = ProfileCoreUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Please check your profile fields.",
        },
        { status: 400 }
      );
    }

    await ensureUserRecords(supabase, user);

    const { data, error } = await supabase
      .from("candidate_profiles")
      .update(parsed.data)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Could not save profile changes." },
        { status: 500 }
      );
    }

    return NextResponse.json({ core: data });
  } catch (err) {
    return NextResponse.json(
      {
        error: sanitizeUserFacingError(
          err,
          "Could not save your profile right now. Please try again."
        ),
      },
      { status: 500 }
    );
  }
}
