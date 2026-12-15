import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";

const ConsentSchema = z.object({
  accepted: z.literal(true),
});

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = ConsentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please check the consent box to continue." },
        { status: 400 }
      );
    }

    await ensureUserRecords(supabase, user);

    const { data, error } = await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          dpdp_consent_accepted: true,
          dpdp_consent_accepted_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      .select("*")
      .single();

    if (error) {
      const hint =
        error.code === "42501"
          ? "Database table permissions are missing. Run supabase/migrations/003_grants_fix.sql in Supabase SQL Editor."
          : `Could not save consent (${error.message}).`;
      return NextResponse.json({ error: hint }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save consent." },
      { status: 500 }
    );
  }
}
