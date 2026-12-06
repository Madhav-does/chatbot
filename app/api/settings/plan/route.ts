import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { PlanTierSchema } from "@/lib/types/domain";

const PlanUpdateSchema = z.object({
  plan_tier: PlanTierSchema,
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
    const parsed = PlanUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });
    }

    await ensureUserRecords(supabase, user);

    const { data, error } = await supabase
      .from("user_settings")
      .update({
        plan_tier: parsed.data.plan_tier,
        plan_updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not update test-mode plan." }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update plan." },
      { status: 500 }
    );
  }
}
