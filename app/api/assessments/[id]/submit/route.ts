import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { AssessmentEvaluationSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();
const SubmitAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        id: z.string(),
        answer: z.string().max(2000),
      })
    )
    .min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedAiUser(request);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { supabase, user, language } = auth.ctx;

  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid assessment ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = SubmitAnswersSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please answer the questions before submitting." }, { status: 400 });
    }

    const { data: assessment } = await supabase
      .from("skill_assessments")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!assessment) {
      return NextResponse.json({ error: "Assessment not found." }, { status: 404 });
    }

    const questions = Array.isArray(assessment.questions) ? assessment.questions : [];
    const maxScore = Math.max(questions.length, 1);

    const systemInstruction = [
      "You are the Skill Assessment Evaluator for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      `Grade the candidate's answers honestly against the questions and rubrics. Score out of ${maxScore}. Identify real strengths, weaknesses, and specific improvement areas.`,
    ].join("\n\n");

    const prompt = [
      `Topic: ${assessment.topic} (${assessment.category}, ${assessment.difficulty})`,
      `Questions & Rubrics:\n${JSON.stringify(questions, null, 2)}`,
      `Candidate Answers:\n${wrapUntrustedInput("assessment_answers", JSON.stringify(parsed.data.answers, null, 2), MAX_TEXT_INPUT_CHARS)}`,
    ].join("\n\n");

    const evalRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: AssessmentEvaluationSchema,
      schemaName: "AssessmentEvaluation",
      temperature: 0.15,
    });

    await logAiUsage(supabase, user.id, "assessment", evalRes.usage);

    const clampedScore = Math.min(Math.max(Math.round(evalRes.data.score), 0), maxScore);
    const completedAt = new Date().toISOString();

    const verificationRecord = {
      record_id: `PRAC-${assessment.id.slice(0, 8).toUpperCase()}`,
      issued_at: completedAt,
      category: assessment.category,
      topic: assessment.topic,
      difficulty: assessment.difficulty,
      score: clampedScore,
      max_score: maxScore,
      disclaimer: "AI-generated practice assessment, not an official certificate",
    };

    const { data: updated, error } = await supabase
      .from("skill_assessments")
      .update({
        status: "completed",
        user_answers: parsed.data.answers,
        score: clampedScore,
        max_score: maxScore,
        strengths: evalRes.data.strengths,
        weaknesses: evalRes.data.weaknesses,
        improvement_areas: evalRes.data.improvement_areas,
        verification_record: verificationRecord,
        completed_at: completedAt,
      })
      .eq("id", assessment.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Could not save assessment result." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      assessment: updated,
      evaluation: evalRes.data,
    });
  } catch (err) {
    return handleApiError(err, "Failed to evaluate assessment.");
  }
}
