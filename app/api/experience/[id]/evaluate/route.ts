import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { ExperienceEvalSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();
const SubmitProjectSchema = z.object({
  submission_notes: z
    .string()
    .trim()
    .min(10, "Describe what you built and tested (at least 10 characters).")
    .max(MAX_TEXT_INPUT_CHARS),
  submission_url: z.string().trim().max(300).optional().default(""),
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
      return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = SubmitProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid project submission." },
        { status: 400 }
      );
    }

    const { data: project } = await supabase
      .from("experience_projects")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const systemInstruction = [
      "You are the Project Evaluator for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Evaluate the candidate's submitted work strictly against the project's defined criteria. Do not invent features they did not mention. Write clean, honest portfolio documentation for them using ONLY what they actually built (with [brackets] for missing details).",
    ].join("\n\n");

    const prompt = [
      `Project: ${project.title}`,
      `Defined Criteria:\n${(project.criteria as string[]).map((c) => `- ${c}`).join("\n")}`,
      `Submission URL: ${parsed.data.submission_url || "[none provided]"}`,
      `Candidate Submission Notes:\n${wrapUntrustedInput("project_submission", parsed.data.submission_notes)}`,
    ].join("\n\n");

    const evalRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: ExperienceEvalSchema,
      schemaName: "ExperienceProjectEvaluation",
      temperature: 0.25,
    });

    await logAiUsage(supabase, user.id, "experience", evalRes.usage);

    const { data: updated, error } = await supabase
      .from("experience_projects")
      .update({
        submission_notes: parsed.data.submission_notes,
        submission_url: parsed.data.submission_url,
        documentation: evalRes.data.polished_documentation,
        evaluation: evalRes.data,
        status: evalRes.data.ready_for_portfolio ? "completed" : "evaluated",
      })
      .eq("id", project.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Could not save project evaluation." },
        { status: 500 }
      );
    }

    return NextResponse.json({ project: updated });
  } catch (err) {
    return handleApiError(err, "Failed to evaluate project.");
  }
}
