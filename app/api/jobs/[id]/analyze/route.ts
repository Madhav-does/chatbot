import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { JobMatchExplanationSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();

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
      return NextResponse.json({ error: "Invalid job ID." }, { status: 400 });
    }

    const { data: job } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!job) {
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    }

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Job Finder & Application Advisor for Candidate AI (India / Tamil Nadu fresher focus).",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Compare the candidate's real profile to this role. NEVER guarantee hiring or salary. Show clear evidence of why it matches or does not match, list eligibility met vs missed, list missing skills, suggest 2-3 realistic alternative roles if gaps are large, and draft an honest tailored cover note using [brackets] for any missing facts.",
    ].join("\n\n");

    const prompt = [
      `Role:\n${wrapUntrustedInput("job_posting", JSON.stringify(job, null, 2))}`,
      `Candidate Profile:\n${profileSnapshot}`,
    ].join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: JobMatchExplanationSchema,
      schemaName: "JobMatchExplanation",
      temperature: 0.25,
    });

    await logAiUsage(supabase, user.id, "jobs", aiRes.usage);

    // Save or update application draft
    const { data: existingApp } = await supabase
      .from("job_applications")
      .select("id")
      .eq("user_id", user.id)
      .eq("job_id", job.id)
      .maybeSingle();

    const appPayload = {
      user_id: user.id,
      job_id: job.id,
      cover_note: aiRes.data.tailored_cover_note,
      match_summary: aiRes.data,
      status: "draft",
    };

    const { data: application } = existingApp
      ? await supabase
          .from("job_applications")
          .update(appPayload)
          .eq("id", existingApp.id)
          .select("*")
          .single()
      : await supabase
          .from("job_applications")
          .insert(appPayload)
          .select("*")
          .single();

    return NextResponse.json({
      analysis: aiRes.data,
      application: application ?? null,
    });
  } catch (err) {
    return handleApiError(err, "Failed to analyze job match.");
  }
}
