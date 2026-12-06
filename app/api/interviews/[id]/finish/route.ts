import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES, getLanguageInstruction } from "@/lib/ai/prompts";
import { InterviewFinalReportSchema } from "@/lib/types/domain";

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
      return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
    }

    const [{ data: session }, { data: turns }] = await Promise.all([
      supabase
        .from("interview_sessions")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("interview_turns")
        .select("*")
        .eq("session_id", id)
        .eq("user_id", user.id)
        .order("turn_number", { ascending: true }),
    ]);

    if (!session) {
      return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
    }

    const answeredTurns = (turns ?? []).filter((t) => t.answer && t.answer.trim().length > 0);
    if (answeredTurns.length === 0) {
      return NextResponse.json(
        { error: "Answer at least one question before generating a report." },
        { status: 400 }
      );
    }

    const summaryText = answeredTurns
      .map(
        (t) =>
          `Q${t.turn_number}: ${t.question}\nAnswer: ${t.answer}\nScores: Clarity ${t.clarity_score}/10, Relevance ${t.relevance_score}/10, Structure ${t.structure_score}/10`
      )
      .join("\n\n");

    const systemInstruction = [
      "You are the Interview Performance Reporter for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      getLanguageInstruction(language),
      "Summarize the mock interview honestly based strictly on the answered turns. Give an overall score out of 100, concrete strengths, weaknesses, and 3-5 practical action items.",
    ].join("\n\n");

    const reportRes = await generateJSON({
      systemInstruction,
      prompt: `Role: ${session.target_role} (${session.mode})\n\n${summaryText}`,
      schema: InterviewFinalReportSchema,
      schemaName: "InterviewFinalReport",
      temperature: 0.25,
    });

    await logAiUsage(supabase, user.id, "interview", reportRes.usage);

    const { data: updated, error } = await supabase
      .from("interview_sessions")
      .update({
        status: "completed",
        overall_score: Math.round(reportRes.data.overall_score),
        summary_report: reportRes.data,
        completed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Could not save interview report." },
        { status: 500 }
      );
    }

    return NextResponse.json({ session: updated });
  } catch (err) {
    return handleApiError(err, "Failed to generate interview report.");
  }
}
