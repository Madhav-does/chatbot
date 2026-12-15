import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { buildProfileBioAssistPrompt } from "@/lib/ai/prompts";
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

    const systemInstruction = buildProfileBioAssistPrompt(language);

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
      fallback: {
        headlines: [
          `${targetRole || "[Target Role]"} Fresher | [Key Skill 1] & [Key Skill 2]`,
        ],
        summaries: [
          "Recent [Degree] graduate focused on [Target Role]. Built academic work using [Skill 1] and [Skill 2], looking for entry-level opportunities to contribute and learn.",
        ],
        notes:
          "Fill in your degree, top 3 skills, and one concrete project detail so I can tailor stronger headlines.",
      },
    });

    await logAiUsage(supabase, user.id, "profile", aiRes.usage);

    return NextResponse.json({
      suggestions: aiRes.data,
      degraded: Boolean(aiRes.usedFallback),
    });
  } catch (err) {
    return handleApiError(err, "Failed to generate professional profile suggestions.");
  }
}
