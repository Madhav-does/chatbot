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
      .update({
        dpdp_consent_accepted: true,
        dpdp_consent_accepted_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not save consent." }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save consent." },
      { status: 500 }
    );
  }
}
