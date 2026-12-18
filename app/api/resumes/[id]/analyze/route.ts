import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { buildResumeAtsPrompt } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { ResumeAtsFeedbackSchema, type ResumeAtsFeedback } from "@/lib/types/domain";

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

    const systemInstruction = buildResumeAtsPrompt(language);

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
      maxOutputTokens: 2048,
      timeoutMs: 30_000,
    });

    await logAiUsage(supabase, user.id, "resume", aiRes.usage);

    const trimmedJd = parsed.data.job_description?.trim() ?? "";
    const enrichedFeedback: ResumeAtsFeedback = {
      ...aiRes.data,
      analyzed_resume_title: resume.title,
      analyzed_at: new Date().toISOString(),
    };
    if (trimmedJd) {
      enrichedFeedback.analyzed_job_description_excerpt = trimmedJd.slice(0, 240);
    } else {
      delete enrichedFeedback.analyzed_job_description_excerpt;
    }

    const { data: updated, error } = await supabase
      .from("resumes")
      .update({
        ats_score: Math.round(enrichedFeedback.ats_score),
        ats_feedback: enrichedFeedback,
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

    return NextResponse.json({ resume: updated, feedback: enrichedFeedback });
  } catch (err) {
    return handleApiError(err, "Failed to analyze resume.");
  }
}
