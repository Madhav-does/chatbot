import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CareerRoadmapOutputSchema } from "@/lib/types/domain";

const CreateRoadmapSchema = z.object({
  target_role: z.string().trim().min(2, "Please enter a target role or interest.").max(140),
  interests: z.string().trim().max(500).optional().default(""),
});

const ToggleStepSchema = z.object({
  roadmap_id: z.string().uuid(),
  step_index: z.number().int().min(0).max(30),
  completed: z.boolean(),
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

    const { data, error } = await supabase
      .from("career_roadmaps")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      return NextResponse.json({ error: "Could not load roadmaps." }, { status: 500 });
    }

    return NextResponse.json({ roadmaps: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load roadmaps." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedAiUser(request);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { supabase, user, language } = auth.ctx;

  try {
    const body = await request.json().catch(() => null);
    const parsed = CreateRoadmapSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid roadmap request." },
        { status: 400 }
      );
    }

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Career Coach for Candidate AI (India / Tamil Nadu fresher focus).",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Create an honest, realistic learning roadmap comparing the candidate's current profile to the target role. List actual skill gaps, 4-6 sequential learning steps with realistic timeframes and free/accessible learning topics, real industry expectations for freshers in India, and career progression notes (without guaranteeing salary or placement).",
    ].join("\n\n");

    const prompt = [
      `Target Role: ${parsed.data.target_role}`,
      parsed.data.interests ? `Candidate Interests: ${parsed.data.interests}` : "",
      `Candidate Profile:\n${profileSnapshot}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: CareerRoadmapOutputSchema,
      schemaName: "CareerRoadmapOutput",
      temperature: 0.3,
    });

    await logAiUsage(supabase, user.id, "career", aiRes.usage);

    const { data: saved, error } = await supabase
      .from("career_roadmaps")
      .insert({
        user_id: user.id,
        target_role: aiRes.data.target_role,
        current_gaps: aiRes.data.current_gaps,
        steps: aiRes.data.steps,
        industry_expectations: aiRes.data.industry_expectations,
        progression_notes: aiRes.data.progression_notes,
      })
      .select("*")
      .single();

    if (error || !saved) {
      return NextResponse.json(
        { error: "Could not save learning roadmap." },
        { status: 500 }
      );
    }

    return NextResponse.json({ roadmap: saved });
  } catch (err) {
    return handleApiError(err, "Failed to generate learning roadmap.");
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
    const parsed = ToggleStepSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid step update." }, { status: 400 });
    }

    const { data: roadmap } = await supabase
      .from("career_roadmaps")
      .select("*")
      .eq("id", parsed.data.roadmap_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!roadmap || !Array.isArray(roadmap.steps)) {
      return NextResponse.json({ error: "Roadmap not found." }, { status: 404 });
    }

    const steps = [...roadmap.steps] as Array<Record<string, unknown>>;
    if (!steps[parsed.data.step_index]) {
      return NextResponse.json({ error: "Step not found." }, { status: 404 });
    }
    steps[parsed.data.step_index] = {
      ...steps[parsed.data.step_index],
      completed: parsed.data.completed,
    };

    const { data: updated, error } = await supabase
      .from("career_roadmaps")
      .update({ steps })
      .eq("id", roadmap.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: "Could not update step." }, { status: 500 });
    }

    return NextResponse.json({ roadmap: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update roadmap." },
      { status: 500 }
    );
  }
}
