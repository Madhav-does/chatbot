import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, BarChart3, CheckSquare, Compass, Mic } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DpdpConsentGate } from "@/components/DpdpConsentGate";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthPageContext } from "@/lib/server/auth-context";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getFullCandidateProfile } from "@/lib/profile/service";
import { calculateProfileCompletion } from "@/lib/profile/completion";

async function ReportsContent() {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) return <SetupNotice />;
  if (!ctx.user) redirect("/login");

  if (!ctx.settings.dpdp_consent_accepted) {
    return (
      <AppShell
        planTier={ctx.settings.plan_tier}
        userLabel={ctx.user.email || ctx.user.phone || undefined}
      >
        <DpdpConsentGate />
      </AppShell>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [interviewsRes, assessmentsRes, roadmapsRes, profile, resumesRes, expProjectsRes] =
    await Promise.all([
      supabase
        .from("interview_sessions")
        .select("*")
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("skill_assessments")
        .select("*")
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("career_roadmaps")
        .select("*")
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: false })
        .limit(5),
      getFullCandidateProfile(supabase, ctx.user.id),
      supabase
        .from("resumes")
        .select("id, ats_score")
        .eq("user_id", ctx.user.id),
      supabase
        .from("experience_projects")
        .select("id, status")
        .eq("user_id", ctx.user.id),
    ]);

  const interviews = interviewsRes.data ?? [];
  const assessments = assessmentsRes.data ?? [];
  const roadmaps = roadmapsRes.data ?? [];
  const resumesList = resumesRes.data ?? [];
  const completion = calculateProfileCompletion(profile, resumesList.length);
  const topAts = resumesList.reduce<number | null>(
    (best, r) => (typeof r.ats_score === "number" && (best === null || r.ats_score > best) ? r.ats_score : best),
    null
  );
  const completedProjects = (expProjectsRes.data ?? []).filter(
    (p) => p.status === "completed" || p.status === "submitted"
  ).length;
  const totalProjectsRecorded = Math.max(profile.projects.length, completedProjects);

  return (
    <AppShell
      planTier={ctx.settings.plan_tier}
      userLabel={ctx.user.email || ctx.user.phone || undefined}
    >
      <div className="mx-auto max-w-4xl px-3 sm:px-6 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Interview &amp; Skill Reports</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Track your mock interview improvement, practice assessment records, and roadmap
              progress over time.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Practice in Chat</span>
          </Link>
        </div>

        {/* Compact Career Progress Overview */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Career Progress Overview</h2>
            <span className="text-xs text-[var(--text-muted)]">
              Goal: {profile.core.career_goals.trim() || "Exploring options"}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <Link
              href="/profile"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1 hover:border-[var(--accent)] transition-colors"
            >
              <div className="text-[11px] text-[var(--text-muted)]">Profile completion</div>
              <div className="text-base font-semibold">{completion.percent}%</div>
            </Link>
            <Link
              href="/resumes"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1 hover:border-[var(--accent)] transition-colors"
            >
              <div className="text-[11px] text-[var(--text-muted)]">Resume status</div>
              <div className="text-base font-semibold">
                {resumesList.length === 0
                  ? "None yet"
                  : topAts !== null
                  ? `ATS ${topAts}/100`
                  : `${resumesList.length} saved`}
              </div>
            </Link>
            <Link
              href="/profile#section-skills"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1 hover:border-[var(--accent)] transition-colors"
            >
              <div className="text-[11px] text-[var(--text-muted)]">Skills &amp; Projects</div>
              <div className="text-base font-semibold">
                {profile.skills.length} skills · {totalProjectsRecorded} projects
              </div>
            </Link>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1">
              <div className="text-[11px] text-[var(--text-muted)]">Practice &amp; roadmaps</div>
              <div className="text-base font-semibold">
                {interviews.length} interviews · {assessments.length} quizzes · {roadmaps.length} roadmaps
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--text-muted)]">
            <div>
              <strong>Saved interests / target roles:</strong>{" "}
              {profile.core.target_roles.length > 0
                ? profile.core.target_roles.join(", ")
                : "Not selected yet"}
            </div>
            <div>
              <strong>Recommended next step:</strong>{" "}
              {completion.missingSections.length > 0 ? (
                <Link href="/profile" className="text-[var(--accent)] font-medium hover:underline">
                  Add {completion.missingSections[0].label.toLowerCase()} (optional)
                </Link>
              ) : resumesList.length === 0 ? (
                <Link href="/resumes" className="text-[var(--accent)] font-medium hover:underline">
                  Upload or create a resume
                </Link>
              ) : (
                <Link href="/" className="text-[var(--accent)] font-medium hover:underline">
                  Ask Candidate AI for a mock interview or role roadmap
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Mock Interview History */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold">Mock Interview History</h2>
          </div>

          {interviews.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No mock interviews completed yet. Try one in Coach.
            </p>
          ) : (
            <div className="space-y-2.5">
              {interviews.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm">
                      {s.target_role} ({String(s.mode).toUpperCase()})
                    </span>
                    <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold">
                      {s.overall_score !== null
                        ? `Score: ${s.overall_score}/100`
                        : s.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {new Date(s.created_at).toLocaleString("en-IN")}
                  </div>
                  {s.summary_report?.honest_summary ? (
                    <p>{s.summary_report.honest_summary}</p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Skill Assessment Verification Records */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold">
              Skill Assessments &amp; Practice Records
            </h2>
          </div>

          {assessments.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No skill assessments taken yet. Start a 5-question practice test in Coach.
            </p>
          ) : (
            <div className="space-y-2.5">
              {assessments.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm">
                      {a.topic} ({a.category})
                    </span>
                    <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold">
                      {a.score !== null ? `${a.score} / ${a.max_score}` : a.status}
                    </span>
                  </div>
                  {a.verification_record ? (
                    <div className="rounded-lg bg-[var(--surface-muted)] p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
                        <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Record: {a.verification_record.record_id}</span>
                      </div>
                      <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                        {a.verification_record.disclaimer}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Career Roadmaps Summary */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold">Active Career Roadmaps</h2>
          </div>

          {roadmaps.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No career roadmaps generated yet.
            </p>
          ) : (
            <div className="space-y-2">
              {roadmaps.map((r) => {
                const steps = Array.isArray(r.steps) ? r.steps : [];
                const done = steps.filter(
                  (s: { completed?: boolean }) => s.completed
                ).length;
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                  >
                    <span className="font-semibold">{r.target_role}</span>
                    <span className="text-[var(--text-muted)]">
                      {done} / {steps.length} steps completed
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading reports...
        </div>
      }
    >
      <ReportsContent />
    </Suspense>
  );
}
