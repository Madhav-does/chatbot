import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CommunicationFeedbackSchema, LanguageCodeSchema } from "@/lib/types/domain";

const PracticeSchema = z.object({
  scenario: z.enum([
    "self_intro",
    "manager",
    "recruiter",
    "meeting",
    "group_discussion",
    "salary_negotiation",
    "workplace",
  ]),
  feedback_language: LanguageCodeSchema.optional(),
  prompt_given: z.string().trim().min(2).max(500),
  user_response: z
    .string()
    .trim()
    .min(2, "Please speak or type your practice response.")
    .max(MAX_TEXT_INPUT_CHARS),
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
      .from("communication_sessions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      return NextResponse.json(
        { error: "Could not load communication practice history." },
        { status: 500 }
      );
    }

    return NextResponse.json({ sessions: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load communication sessions." },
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
    const parsed = PracticeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid communication input." },
        { status: 400 }
      );
    }

    const feedbackLang = parsed.data.feedback_language ?? language;

    const systemInstruction = [
      "You are the Communication Coach for Candidate AI (spoken English & workplace communication for Indian freshers).",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(feedbackLang),
      "Give honest, encouraging, practical feedback on clarity, tone, and grammar. Provide 1-3 improved English sentence rewrites from what the user actually said, 2-4 simple vocabulary tips, and one realistic next role-play prompt to continue practicing. Do NOT claim accurate pronunciation scoring.",
    ].join("\n\n");

    const prompt = [
      `Scenario: ${parsed.data.scenario}`,
      `Prompt / Role-play line given to candidate: ${parsed.data.prompt_given}`,
      `Candidate Spoken/Typed Response:\n${wrapUntrustedInput("communication_response", parsed.data.user_response)}`,
    ].join("\n\n");

    const aiRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: CommunicationFeedbackSchema,
      schemaName: "CommunicationFeedback",
      temperature: 0.3,
    });

    await logAiUsage(supabase, user.id, "communication", aiRes.usage);

    const { data: saved, error } = await supabase
      .from("communication_sessions")
      .insert({
        user_id: user.id,
        scenario: parsed.data.scenario,
        language: feedbackLang,
        prompt_given: parsed.data.prompt_given,
        user_response: parsed.data.user_response,
        improved_sentences: aiRes.data.improved_sentences,
        vocabulary_tips: aiRes.data.vocabulary_tips,
        feedback: aiRes.data.feedback,
      })
      .select("*")
      .single();

    if (error || !saved) {
      return NextResponse.json(
        { error: "Could not save communication practice." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      session: saved,
      next_prompt: aiRes.data.next_prompt,
    });
  } catch (err) {
    return handleApiError(err, "Failed to evaluate communication practice.");
  }
}
