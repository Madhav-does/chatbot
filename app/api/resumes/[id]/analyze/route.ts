import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { ResumeAtsFeedbackSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();
const AnalyzeSchema = z.object({
  job_description: z
    .string()
    .trim()
    .max(
      MAX_TEXT_INPUT_CHARS,
      `Job description must be under ${MAX_TEXT_INPUT_CHARS.toLocaleString()} characters.`
    )
    .optional()
    .default(""),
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
      return NextResponse.json({ error: "Invalid resume ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = AnalyzeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input." },
        { status: 400 }
      );
    }

    const { data: resume } = await supabase
      .from("resumes")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!resume) {
      return NextResponse.json({ error: "Resume not found." }, { status: 404 });
    }

    const systemInstruction = [
      "You are the ATS & Resume Reviewer for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Check ATS compatibility, formatting clarity, grammar/spelling, weak lines (rewrite into achievement-based statements using [brackets] for any missing numbers — NEVER invent numbers), and if a Job Description is provided, compare skills and list missing ones honestly.",
    ].join("\n\n");

    const promptParts = [
      `Target Role: ${resume.role_target}`,
      `Resume JSON:\n${wrapUntrustedInput("resume_content", JSON.stringify(resume.content, null, 2))}`,
    ];

    if (parsed.data.job_description) {
      promptParts.push(
        `Pasted Job Description:\n${wrapUntrustedInput("job_description", parsed.data.job_description)}`
      );
    }

    const aiRes = await generateJSON({
      systemInstruction,
      prompt: promptParts.join("\n\n"),
      schema: ResumeAtsFeedbackSchema,
      schemaName: "ResumeAtsFeedback",
      temperature: 0.25,
    });

    await logAiUsage(supabase, user.id, "resume", aiRes.usage);

    const { data: updated, error } = await supabase
      .from("resumes")
      .update({
        ats_score: Math.round(aiRes.data.ats_score),
        ats_feedback: aiRes.data,
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Could not save ATS feedback." },
        { status: 500 }
      );
    }

    return NextResponse.json({ resume: updated, feedback: aiRes.data });
  } catch (err) {
    return handleApiError(err, "Failed to analyze resume.");
  }
}
