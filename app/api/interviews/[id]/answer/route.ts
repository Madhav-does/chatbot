import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { InterviewTurnEvalSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();
const SubmitAnswerSchema = z.object({
  turn_id: z.string().uuid(),
  answer: z.string().trim().min(2, "Please enter or speak your answer.").max(MAX_TEXT_INPUT_CHARS),
  wpm_estimate: z.number().int().min(0).max(500).nullable().optional(),
  filler_count: z.number().int().min(0).max(500).nullable().optional(),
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
      return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = SubmitAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid answer input." },
        { status: 400 }
      );
    }

    const [{ data: session }, { data: turn }] = await Promise.all([
      supabase
        .from("interview_sessions")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("interview_turns")
        .select("*")
        .eq("id", parsed.data.turn_id)
        .eq("session_id", id)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (!session || !turn) {
      return NextResponse.json({ error: "Interview question not found." }, { status: 404 });
    }

    const systemInstruction = [
      "You are the Interview Coach evaluator for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Score the candidate's answer honestly (1-10) on clarity, relevance, and structure. List specific weak_flags if the answer is vague, incomplete, or off-topic. Provide a concrete better_structure template (using [brackets] for facts they should supply), and ask ONE logical follow_up_question based on their answer.",
    ].join("\n\n");

    const prompt = [
      `Role: ${session.target_role} (${session.mode})`,
      `Question asked: ${turn.question}`,
      `Candidate Answer:\n${wrapUntrustedInput("interview_answer", parsed.data.answer)}`,
    ].join("\n\n");

    const evalRes = await generateJSON({
      systemInstruction,
      prompt,
      schema: InterviewTurnEvalSchema,
      schemaName: "InterviewTurnEval",
      temperature: 0.25,
    });

    await logAiUsage(supabase, user.id, "interview", evalRes.usage);

    const { data: updatedTurn, error: updErr } = await supabase
      .from("interview_turns")
      .update({
        answer: parsed.data.answer,
        wpm_estimate: parsed.data.wpm_estimate ?? null,
        filler_count: parsed.data.filler_count ?? null,
        clarity_score: Math.round(evalRes.data.clarity_score),
        relevance_score: Math.round(evalRes.data.relevance_score),
        structure_score: Math.round(evalRes.data.structure_score),
        weak_flags: evalRes.data.weak_flags,
        feedback: evalRes.data.feedback,
        better_structure: evalRes.data.better_structure,
        follow_up_question: evalRes.data.follow_up_question,
      })
      .eq("id", turn.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updErr || !updatedTurn) {
      return NextResponse.json({ error: "Could not save answer feedback." }, { status: 500 });
    }

    // Create next turn with follow-up question
    const { data: nextTurn } = await supabase
      .from("interview_turns")
      .insert({
        session_id: session.id,
        user_id: user.id,
        turn_number: turn.turn_number + 1,
        question: evalRes.data.follow_up_question,
      })
      .select("*")
      .single();

    return NextResponse.json({
      evaluatedTurn: updatedTurn,
      nextTurn: nextTurn ?? null,
    });
  } catch (err) {
    return handleApiError(err, "Failed to evaluate interview answer.");
  }
}
