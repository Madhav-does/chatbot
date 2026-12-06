import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const [
      settings,
      profile,
      education,
      skills,
      experiences,
      projects,
      conversations,
      messages,
      proposals,
      usageLogs,
      resumes,
      ownedJobs,
      jobApplications,
      careerRoadmaps,
      interviewSessions,
      interviewTurns,
      communicationSessions,
      skillAssessments,
      experienceProjects,
      paymentOrders,
    ] = await Promise.all([
      supabase.from("user_settings").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("candidate_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("candidate_education").select("*").eq("user_id", user.id),
      supabase.from("candidate_skills").select("*").eq("user_id", user.id),
      supabase.from("candidate_experiences").select("*").eq("user_id", user.id),
      supabase.from("candidate_projects").select("*").eq("user_id", user.id),
      supabase.from("chat_conversations").select("*").eq("user_id", user.id),
      supabase.from("chat_messages").select("*").eq("user_id", user.id),
      supabase.from("profile_change_proposals").select("*").eq("user_id", user.id),
      supabase.from("ai_usage_logs").select("*").eq("user_id", user.id),
      supabase.from("resumes").select("*").eq("user_id", user.id),
      supabase.from("jobs").select("*").eq("user_id", user.id),
      supabase.from("job_applications").select("*").eq("user_id", user.id),
      supabase.from("career_roadmaps").select("*").eq("user_id", user.id),
      supabase.from("interview_sessions").select("*").eq("user_id", user.id),
      supabase.from("interview_turns").select("*").eq("user_id", user.id),
      supabase.from("communication_sessions").select("*").eq("user_id", user.id),
      supabase.from("skill_assessments").select("*").eq("user_id", user.id),
      supabase.from("experience_projects").select("*").eq("user_id", user.id),
      supabase.from("payment_orders").select("*").eq("user_id", user.id),
    ]);

    const exportBundle = {
      exported_at: new Date().toISOString(),
      account: {
        id: user.id,
        email: user.email ?? null,
        phone: user.phone ?? null,
      },
      settings: settings.data ?? null,
      candidate_profile: profile.data ?? null,
      education: education.data ?? [],
      skills: skills.data ?? [],
      experiences: experiences.data ?? [],
      projects: projects.data ?? [],
      resumes: resumes.data ?? [],
      imported_jobs: ownedJobs.data ?? [],
      job_applications: jobApplications.data ?? [],
      career_roadmaps: careerRoadmaps.data ?? [],
      interview_sessions: interviewSessions.data ?? [],
      interview_turns: interviewTurns.data ?? [],
      communication_sessions: communicationSessions.data ?? [],
      skill_assessments: skillAssessments.data ?? [],
      experience_projects: experienceProjects.data ?? [],
      payment_orders: paymentOrders.data ?? [],
      chat_conversations: conversations.data ?? [],
      chat_messages: messages.data ?? [],
      profile_change_proposals: proposals.data ?? [],
      ai_usage_logs: usageLogs.data ?? [],
    };

    const filename = `candidate-ai-data-${new Date().toISOString().slice(0, 10)}.json`;

    return new NextResponse(JSON.stringify(exportBundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export data." },
      { status: 500 }
    );
  }
}
