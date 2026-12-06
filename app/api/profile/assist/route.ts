import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { ProfessionalBioSuggestionsSchema } from "@/lib/types/domain";

const AssistSchema = z.object({
  target_role: z.string().trim().max(120).optional().default(""),
});

export async function POST(request: Request) {
  const auth = await requireAuthorizedAiUser(request);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { supabase, user, language } = auth.ctx;

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = AssistSchema.safeParse(body);
    const targetRole = parsed.success ? parsed.data.target_role : "";

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Professional Profile Assistant for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Write 2-3 clear, honest professional headlines and 2-3 short summary/bio drafts grounded ONLY in the candidate's real profile. Use [brackets] where details are missing.",
    ].join("\n\n");

    const prompt = [
      targetRole ? `Focus role: ${targetRole}` : "",
      `Candidate Profile:\n${profileSnapshot}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: ProfessionalBioSuggestionsSchema,
      schemaName: "ProfessionalBioSuggestions",
      temperature: 0.35,
    });

    await logAiUsage(supabase, user.id, "profile", aiRes.usage);

    return NextResponse.json({ suggestions: aiRes.data });
  } catch (err) {
    return handleApiError(err, "Failed to generate professional profile suggestions.");
  }
}
