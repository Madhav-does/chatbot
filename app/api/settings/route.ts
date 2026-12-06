import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { LanguageCodeSchema } from "@/lib/types/domain";
import { checkDailyChatEntitlement } from "@/lib/entitlements";

const UpdateSettingsSchema = z.object({
  preferred_language: LanguageCodeSchema,
});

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

    const { data: settings, error } = await supabase
      .from("user_settings")
      .select("*")
      .eq("user_id", user.id)
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not load settings." }, { status: 500 });
    }

    const entitlement = await checkDailyChatEntitlement(supabase, user.id);

    const today = new Date().toISOString().slice(0, 10);
    const { data: usageRows } = await supabase
      .from("ai_usage_logs")
      .select("input_tokens, output_tokens, total_tokens")
      .eq("user_id", user.id)
      .eq("usage_date", today);

    const todayTokens = (usageRows ?? []).reduce(
      (acc, r) => ({
        inputTokens: acc.inputTokens + (r.input_tokens ?? 0),
        outputTokens: acc.outputTokens + (r.output_tokens ?? 0),
        totalTokens: acc.totalTokens + (r.total_tokens ?? 0),
      }),
      { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    );

    return NextResponse.json({
      settings,
      entitlement,
      todayTokens,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings." },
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
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid language option selected." },
        { status: 400 }
      );
    }

    await ensureUserRecords(supabase, user);

    const { data, error } = await supabase
      .from("user_settings")
      .update({ preferred_language: parsed.data.preferred_language })
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not update language setting." }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings." },
      { status: 500 }
    );
  }
}
