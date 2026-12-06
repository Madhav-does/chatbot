import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { formatProfileForPrompt, getFullCandidateProfile } from "@/lib/profile/service";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const StartInterviewSchema = z.object({
  mode: z.enum(["hr", "technical", "mixed"]).default("mixed"),
  target_role: z.string().trim().min(2).max(120).default("Software Trainee"),
  job_description: z.string().trim().max(MAX_TEXT_INPUT_CHARS).optional().default(""),
});

const FirstQuestionSchema = z.object({
  first_question: z.string().min(5),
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

    const [sessionsRes, turnsRes] = await Promise.all([
      supabase
        .from("interview_sessions")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("interview_turns")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

    return NextResponse.json({
      sessions: sessionsRes.data ?? [],
      turns: turnsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load interviews." },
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
    const parsed = StartInterviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid interview settings." },
        { status: 400 }
      );
    }

    const profile = await getFullCandidateProfile(supabase, user.id);
    const profileSnapshot = formatProfileForPrompt(profile);

    const systemInstruction = [
      "You are the Mock Interviewer for Candidate AI (Indian fresher focus).",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Generate ONE clear opening interview question grounded ONLY in the candidate's real profile or the provided job description. Do not invent projects or jobs they didn't list.",
    ].join("\n\n");

    const prompt = [
      `Interview Mode: ${parsed.data.mode.toUpperCase()}`,
      `Target Role: ${parsed.data.target_role}`,
      `Candidate Profile:\n${profileSnapshot}`,
      parsed.data.job_description
        ? `Job Description:\n${wrapUntrustedInput("job_description", parsed.data.job_description)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: FirstQuestionSchema,
      schemaName: "FirstInterviewQuestion",
      temperature: 0.4,
    });

    await logAiUsage(supabase, user.id, "interview", aiRes.usage);

    const { data: session, error: sessErr } = await supabase
      .from("interview_sessions")
      .insert({
        user_id: user.id,
        mode: parsed.data.mode,
        target_role: parsed.data.target_role,
        job_description: parsed.data.job_description,
        status: "in_progress",
      })
      .select("*")
      .single();

    if (sessErr || !session) {
      return NextResponse.json(
        { error: "Could not start interview session." },
        { status: 500 }
      );
    }

    const { data: turn, error: turnErr } = await supabase
      .from("interview_turns")
      .insert({
        session_id: session.id,
        user_id: user.id,
        turn_number: 1,
        question: aiRes.data.first_question,
      })
      .select("*")
      .single();

    if (turnErr || !turn) {
      return NextResponse.json(
        { error: "Could not create opening question." },
        { status: 500 }
      );
    }

    return NextResponse.json({ session, turn });
  } catch (err) {
    return handleApiError(err, "Failed to start mock interview.");
  }
}
