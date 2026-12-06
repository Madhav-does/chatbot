import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { jobSource } from "@/lib/jobs/source";
import { ExperienceRecommendationSchema } from "@/lib/types/domain";

const RecommendSchema = z.object({
  goal: z.string().trim().max(240).optional().default(""),
  skill_level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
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

    const [projectsRes, internships, assignments] = await Promise.all([
      supabase
        .from("experience_projects")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false }),
      jobSource.listJobs(supabase, { kind: "internship" }),
      jobSource.listJobs(supabase, { kind: "assignment" }),
    ]);

    return NextResponse.json({
      projects: projectsRes.data ?? [],
      opportunities: [...internships, ...assignments],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load experience builder." },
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
    const parsed = RecommendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid project request." }, { status: 400 });
    }

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Experience Builder Coach for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Recommend 2-3 practical, portfolio-worthy hands-on projects suited to the candidate's real skills, goal, and chosen skill level. Define clear, checkable evaluation criteria and a short documentation outline for each project.",
    ].join("\n\n");

    const prompt = [
      `Skill Level: ${parsed.data.skill_level}`,
      `Goal: ${parsed.data.goal || "Use candidate profile career goals"}`,
      `Candidate Profile:\n${profileSnapshot}`,
    ].join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: ExperienceRecommendationSchema,
      schemaName: "ExperienceRecommendations",
      temperature: 0.35,
    });

    await logAiUsage(supabase, user.id, "experience", aiRes.usage);

    const rows = aiRes.data.projects.map((p) => ({
      user_id: user.id,
      title: p.title,
      goal_alignment: p.goal_alignment,
      skill_level: p.skill_level,
      criteria: p.criteria,
      documentation: p.documentation_outline,
      status: "recommended",
    }));

    const { data: inserted, error } = await supabase
      .from("experience_projects")
      .insert(rows)
      .select("*");

    if (error || !inserted) {
      return NextResponse.json(
        { error: "Could not save recommended projects." },
        { status: 500 }
      );
    }

    return NextResponse.json({ projects: inserted });
  } catch (err) {
    return handleApiError(err, "Failed to recommend projects.");
  }
}
