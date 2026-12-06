import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { AssessmentGeneratedSchema } from "@/lib/types/domain";

const CreateAssessmentSchema = z.object({
  category: z.enum(["aptitude", "technical", "programming", "domain"]).default("technical"),
  topic: z.string().trim().max(120).optional().default(""),
  difficulty: z.enum(["beginner", "fresher", "intermediate"]).default("fresher"),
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
      .from("skill_assessments")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      return NextResponse.json(
        { error: "Could not load skill assessments." },
        { status: 500 }
      );
    }

    return NextResponse.json({ assessments: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load assessments." },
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
    const parsed = CreateAssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid test settings." },
        { status: 400 }
      );
    }

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Skill Assessment Generator for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Generate a practical 5-question practice test tailored to the candidate's profile and chosen category/topic. Mix multiple-choice (4 options) and short practical questions. Include clear answer rubrics.",
    ].join("\n\n");

    const prompt = [
      `Category: ${parsed.data.category}`,
      `Difficulty: ${parsed.data.difficulty}`,
      `Topic focus: ${parsed.data.topic || "Based on candidate profile skills and target roles"}`,
      `Candidate Profile:\n${profileSnapshot}`,
    ].join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: AssessmentGeneratedSchema,
      schemaName: "GeneratedAssessment",
      temperature: 0.3,
    });

    await logAiUsage(supabase, user.id, "assessment", aiRes.usage);

    const { data: saved, error } = await supabase
      .from("skill_assessments")
      .insert({
        user_id: user.id,
        category: parsed.data.category,
        topic: aiRes.data.topic,
        difficulty: parsed.data.difficulty,
        status: "in_progress",
        questions: aiRes.data.questions,
        max_score: aiRes.data.questions.length,
      })
      .select("*")
      .single();

    if (error || !saved) {
      return NextResponse.json(
        { error: "Could not save generated assessment." },
        { status: 500 }
      );
    }

    return NextResponse.json({ assessment: saved });
  } catch (err) {
    return handleApiError(err, "Failed to generate skill assessment.");
  }
}
