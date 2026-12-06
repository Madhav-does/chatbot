"use client";

import { useState } from "react";
import {
  Award,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  Columns2,
  Compass,
  Download,
  FileText,
  FolderGit2,
  Sparkles,
} from "lucide-react";
import type { ChatWidget, ResumeAtsFeedback } from "@/lib/types/domain";

export function ChatWidgetRenderer({ widget }: { widget: ChatWidget }) {
  switch (widget.kind) {
    case "resume_card":
      return <InChatResumeCard resume={widget.resume} />;
    case "jobs_list":
      return <InChatJobsCard jobs={widget.jobs} />;
    case "roadmap_card":
      return <InChatRoadmapCard roadmap={widget.roadmap} />;
    case "quiz_card":
      return <InChatQuizCard assessment={widget.assessment} />;
    case "project_card":
      return <InChatProjectsCard projects={widget.projects} />;
    default:
      return null;
  }
}

function InChatResumeCard({
  resume,
}: {
  resume: Extract<ChatWidget, { kind: "resume_card" }>["resume"];
}) {
  const [jdOpen, setJdOpen] = useState(false);
  const [jdText, setJdText] = useState("");
  const [busy, setBusy] = useState(false);
  const [atsScore, setAtsScore] = useState<number | null>(resume.ats_score);
  const [feedback, setFeedback] = useState<ResumeAtsFeedback | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function runAts() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/resumes/${resume.id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_description: jdText }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "ATS check failed.");
        return;
      }
      setAtsScore(json.feedback.ats_score);
      setFeedback(json.feedback);
      setJdOpen(false);
    } catch {
      setErr("Network error while running ATS check.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-sm">
          <FileText className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{resume.title}</span>
          {resume.is_master ? (
            <span className="rounded-full bg-[var(--accent)] text-[var(--accent-text)] px-2 py-0.5 text-[10px] font-semibold">
              Master
            </span>
          ) : null}
        </div>
        {atsScore !== null ? (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-semibold">
            ATS: {atsScore}/100
          </span>
        ) : null}
      </div>

      <div className="text-[var(--text-muted)]">Target role: {resume.role_target}</div>

      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/resumes/${resume.id}/export?format=pdf`}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export PDF</span>
        </a>
        <a
          href={`/api/resumes/${resume.id}/export?format=docx`}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 font-semibold hover:bg-[var(--surface-muted)]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export DOCX</span>
        </a>
        <button
          type="button"
          onClick={() => setJdOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 font-medium"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>ATS / JD Check</span>
        </button>
      </div>

      {jdOpen ? (
        <div className="space-y-2 pt-1">
          <textarea
            rows={3}
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            placeholder="Optional: Paste a Job Description to compare missing skills..."
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAts()}
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-text)] disabled:opacity-50"
          >
            {busy ? "Checking..." : "Run Check"}
          </button>
        </div>
      ) : null}

      {err ? <p className="text-[var(--danger)]">{err}</p> : null}

      {feedback ? (
        <div className="rounded-lg bg-[var(--surface-muted)] p-2.5 space-y-1.5 text-[11px]">
          <p className="font-medium">{feedback.summary_verdict}</p>
          {feedback.missing_keywords_or_skills.length > 0 ? (
            <div>
              <strong>Missing skills:</strong>{" "}
              {feedback.missing_keywords_or_skills.join(", ")}
            </div>
          ) : null}
          {feedback.weak_lines_rewritten.slice(0, 2).map((w, i) => (
            <div key={i} className="border-t border-[var(--border)] pt-1">
              <div className="text-[var(--text-muted)]">Before: {w.original}</div>
              <div className="font-semibold">After: {w.improved}</div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function InChatJobsCard({
  jobs,
}: {
  jobs: Extract<ChatWidget, { kind: "jobs_list" }>["jobs"];
}) {
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [analyses, setAnalyses] = useState<
    Record<
      string,
      {
        match_summary: string;
        eligibility_met: string[];
        eligibility_missed: string[];
        alternative_careers: string[];
        tailored_cover_note: string;
      }
    >
  >({});
  const [err, setErr] = useState<string | null>(null);

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  async function analyzeJob(id: string) {
    setBusyJobId(id);
    setErr(null);
    try {
      const res = await fetch(`/api/jobs/${id}/analyze`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "Could not analyze job.");
        return;
      }
      setAnalyses((prev) => ({ ...prev, [id]: json.analysis }));
    } catch {
      setErr("Network error while checking job match.");
    } finally {
      setBusyJobId(null);
    }
  }

  const compared = jobs.filter((j) => compareIds.includes(j.id));

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-sm">
          <Briefcase className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>Matching Roles &amp; Internships</span>
        </div>
        {compareIds.length > 0 ? (
          <button
            type="button"
            onClick={() => setCompareIds([])}
            className="text-[11px] underline text-[var(--text-muted)]"
          >
            Clear compare ({compareIds.length}/2)
          </button>
        ) : null}
      </div>

      {err ? <p className="text-[var(--danger)]">{err}</p> : null}

      {compared.length === 2 ? (
        <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--bg)] p-2.5 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Side-by-Side Comparison</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            {compared.map((c) => (
              <div key={c.id} className="rounded border border-[var(--border)] p-2 space-y-1">
                <div className="font-semibold">{c.title}</div>
                <div className="text-[var(--text-muted)]">
                  {c.company} · {c.location}
                </div>
                <div>Overlap: {c.matchPercent}%</div>
                <div>Missing: {c.missingSkills.join(", ") || "None"}</div>
                <div>Pay: {c.stipend_or_ctc || "Not listed"}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        {jobs.map((job) => {
          const analysis = analyses[job.id];
          const isComp = compareIds.includes(job.id);
          return (
            <div
              key={job.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">
                    {job.title}{" "}
                    <span className="text-[10px] uppercase text-[var(--text-muted)]">
                      ({job.kind})
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {job.company} · {job.location}
                    {job.stipend_or_ctc ? ` · ${job.stipend_or_ctc}` : ""}
                  </div>
                </div>
                <span className="rounded-full border border-[var(--accent)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                  {job.matchPercent}% match
                </span>
              </div>

              <div className="text-[11px]">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Matched: {job.matchedSkills.join(", ") || "None yet"}
                </span>
                {job.missingSkills.length > 0 ? (
                  <span className="text-amber-600 dark:text-amber-400">
                    {" "}
                    · Missing: {job.missingSkills.join(", ")}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => toggleCompare(job.id)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    isComp
                      ? "border-[var(--accent)] text-[var(--accent)]"
                      : "border-[var(--border)]"
                  }`}
                >
                  {isComp ? "Selected" : "Compare"}
                </button>
                <button
                  type="button"
                  disabled={busyJobId === job.id}
                  onClick={() => void analyzeJob(job.id)}
                  className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] disabled:opacity-50"
                >
                  {busyJobId === job.id
                    ? "Drafting..."
                    : "Eligibility & Cover Note"}
                </button>
              </div>

              {analysis ? (
                <div className="rounded-md bg-[var(--surface-muted)] p-2 space-y-1 text-[11px]">
                  <p>{analysis.match_summary}</p>
                  <div>
                    <strong>Eligibility met:</strong>{" "}
                    {analysis.eligibility_met.join("; ") || "See details"}
                  </div>
                  {analysis.eligibility_missed.length > 0 ? (
                    <div>
                      <strong>Missed / gaps:</strong>{" "}
                      {analysis.eligibility_missed.join("; ")}
                    </div>
                  ) : null}
                  {analysis.alternative_careers.length > 0 ? (
                    <div>
                      <strong>Alternatives:</strong>{" "}
                      {analysis.alternative_careers.join(", ")}
                    </div>
                  ) : null}
                  <div className="pt-1">
                    <strong>Draft Cover Note:</strong>
                    <p className="whitespace-pre-wrap mt-0.5 rounded bg-[var(--surface)] p-2">
                      {analysis.tailored_cover_note}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function InChatRoadmapCard({
  roadmap,
}: {
  roadmap: Extract<ChatWidget, { kind: "roadmap_card" }>["roadmap"];
}) {
  const [steps, setSteps] = useState(roadmap.steps);

  async function toggle(idx: number, completed: boolean) {
    setSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, completed } : s))
    );
    await fetch("/api/career", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roadmap_id: roadmap.id,
        step_index: idx,
        completed,
      }),
    });
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex items-center gap-1.5 font-semibold text-sm">
        <Compass className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>Learning Roadmap: {roadmap.target_role}</span>
      </div>
      {roadmap.current_gaps.length > 0 ? (
        <div className="text-[11px] text-[var(--text-muted)]">
          Skill gaps: {roadmap.current_gaps.join(", ")}
        </div>
      ) : null}
      <div className="space-y-1.5">
        {steps.map((st, idx) => (
          <label
            key={idx}
            className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={Boolean(st.completed)}
              onChange={(e) => void toggle(idx, e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <div>
              <div className="font-semibold">
                {st.title} ({st.duration})
              </div>
              {st.skills.length > 0 ? (
                <div className="text-[11px] text-[var(--text-muted)]">
                  {st.skills.join(", ")}
                </div>
              ) : null}
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}

function InChatQuizCard({
  assessment: initial,
}: {
  assessment: Extract<ChatWidget, { kind: "quiz_card" }>["assessment"];
}) {
  const [assessment, setAssessment] = useState(initial);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submitQuiz(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const payload = assessment.questions.map((q) => ({
        id: q.id,
        answer: answers[q.id] ?? "",
      }));
      const res = await fetch(`/api/assessments/${assessment.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "Could not grade assessment.");
        return;
      }
      setAssessment(json.assessment);
    } catch {
      setErr("Network error submitting quiz.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-sm">
          <Award className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>Skill Practice Test: {assessment.topic}</span>
        </div>
        <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] uppercase">
          {assessment.status}
        </span>
      </div>

      {err ? <p className="text-[var(--danger)]">{err}</p> : null}

      {assessment.status === "in_progress" ? (
        <form onSubmit={submitQuiz} className="space-y-2.5">
          {assessment.questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1.5"
            >
              <div className="font-semibold">
                {idx + 1}. {q.question}
              </div>
              {q.type === "mcq" && q.options.length > 0 ? (
                <div className="space-y-1">
                  {q.options.map((opt, oIdx) => (
                    <label key={oIdx} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name={`chat-quiz-${assessment.id}-${q.id}`}
                        checked={answers[q.id] === opt}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                        }
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <input
                  type="text"
                  value={answers[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                  placeholder="Type your answer..."
                  className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1"
                />
              )}
            </div>
          ))}
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-text)] disabled:opacity-50"
          >
            {busy ? "Grading..." : "Submit Answers"}
          </button>
        </form>
      ) : (
        <div className="space-y-2">
          <div className="font-semibold text-sm">
            Score: {assessment.score} / {assessment.max_score}
          </div>
          {assessment.strengths?.length ? (
            <div>
              <strong>Strengths:</strong> {assessment.strengths.join("; ")}
            </div>
          ) : null}
          {assessment.weaknesses?.length ? (
            <div>
              <strong>Improvement areas:</strong> {assessment.weaknesses.join("; ")}
            </div>
          ) : null}
          {assessment.verification_record ? (
            <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--bg)] p-2.5 space-y-0.5">
              <div className="flex items-center gap-1 font-semibold text-[var(--accent)]">
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Practice Record: {assessment.verification_record.record_id}</span>
              </div>
              <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                {assessment.verification_record.disclaimer}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function InChatProjectsCard({
  projects,
}: {
  projects: Extract<ChatWidget, { kind: "project_card" }>["projects"];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<
    Record<
      string,
      {
        honest_feedback: string;
        polished_documentation: string;
        ready_for_portfolio: boolean;
      }
    >
  >({});
  const [err, setErr] = useState<string | null>(null);

  async function evaluate(projectId: string) {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/experience/${projectId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submission_notes: notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "Evaluation failed.");
        return;
      }
      setResults((prev) => ({ ...prev, [projectId]: json.project.evaluation }));
      setOpenId(null);
      setNotes("");
    } catch {
      setErr("Network error evaluating project.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex items-center gap-1.5 font-semibold text-sm">
        <FolderGit2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>Recommended Portfolio Projects</span>
      </div>
      {err ? <p className="text-[var(--danger)]">{err}</p> : null}
      <div className="space-y-2">
        {projects.map((p) => {
          const res = results[p.id];
          return (
            <div
              key={p.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1.5"
            >
              <div className="font-semibold">
                {p.title}{" "}
                <span className="text-[10px] uppercase text-[var(--text-muted)]">
                  ({p.skill_level})
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{p.goal_alignment}</p>
              <ul className="list-disc pl-4 text-[11px] text-[var(--text-muted)]">
                {p.criteria.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setOpenId(openId === p.id ? null : p.id)}
                className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-medium"
              >
                {openId === p.id ? "Cancel" : "Submit Work for Review"}
              </button>

              {openId === p.id ? (
                <div className="space-y-1.5 pt-1">
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Describe what you built and tested..."
                    className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || notes.trim().length < 10}
                    onClick={() => void evaluate(p.id)}
                    className="rounded-md bg-[var(--accent)] px-3 py-1 font-semibold text-[var(--accent-text)] disabled:opacity-50"
                  >
                    {busy ? "Evaluating..." : "Evaluate Criteria"}
                  </button>
                </div>
              ) : null}

              {res ? (
                <div className="rounded bg-[var(--surface-muted)] p-2 space-y-1 text-[11px]">
                  <div className="flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>
                      {res.ready_for_portfolio ? "Portfolio Ready" : "Needs Revision"}
                    </span>
                  </div>
                  <p>{res.honest_feedback}</p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
