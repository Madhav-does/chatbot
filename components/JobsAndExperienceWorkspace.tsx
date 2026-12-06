"use client";

import { useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  Columns2,
  FolderGit2,
  Plus,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import type { JobMatchExplanationSchema, JobRecord } from "@/lib/types/domain";
import type { z } from "zod";

type RankedJob = JobRecord & {
  match: {
    matchedSkills: string[];
    missingSkills: string[];
    matchPercent: number;
  };
};

type JobApplication = {
  id: string;
  job_id: string;
  cover_note: string;
  match_summary: z.infer<typeof JobMatchExplanationSchema>;
  status: string;
};

type ExperienceProject = {
  id: string;
  title: string;
  goal_alignment: string;
  skill_level: string;
  criteria: string[];
  submission_notes: string;
  submission_url: string;
  documentation: string;
  evaluation: {
    passed_criteria: string[];
    missing_criteria: string[];
    honest_feedback: string;
    polished_documentation: string;
    ready_for_portfolio: boolean;
  } | null;
  status: string;
};

export function JobsAndExperienceWorkspace({
  initialJobs,
  initialApplications,
  initialProjects,
  initialSourceName,
}: {
  initialJobs: RankedJob[];
  initialApplications: JobApplication[];
  initialProjects: ExperienceProject[];
  initialSourceName: string;
}) {
  const [tab, setTab] = useState<"jobs" | "experience">("jobs");
  const [jobs, setJobs] = useState<RankedJob[]>(initialJobs);
  const [applications, setApplications] = useState<JobApplication[]>(initialApplications);
  const [projects, setProjects] = useState<ExperienceProject[]>(initialProjects);

  // Jobs filter + compare
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [analyzingJobId, setAnalyzingJobId] = useState<string | null>(null);

  // Manual / CSV add
  const [showAddForm, setShowAddForm] = useState(false);
  const [addMode, setAddMode] = useState<"manual" | "csv">("manual");
  const [mTitle, setMTitle] = useState("");
  const [mCompany, setMCompany] = useState("");
  const [mLocation, setMLocation] = useState("Chennai, Tamil Nadu");
  const [mKind, setMKind] = useState<"job" | "internship" | "apprenticeship" | "assignment">("job");
  const [mSkills, setMSkills] = useState("");
  const [mQual, setMQual] = useState("");
  const [mPay, setMPay] = useState("");
  const [mDesc, setMDesc] = useState("");
  const [csvText, setCsvText] = useState("");
  const [importing, setImporting] = useState(false);

  // Experience builder
  const [goalInput, setGoalInput] = useState("");
  const [skillLevel, setSkillLevel] = useState<"beginner" | "intermediate" | "advanced">("beginner");
  const [recommending, setRecommending] = useState(false);
  const [activeProjId, setActiveProjId] = useState<string | null>(
    initialProjects[0]?.id ?? null
  );
  const [subNotes, setSubNotes] = useState("");
  const [subUrl, setSubUrl] = useState("");
  const [evaluating, setEvaluating] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshJobs() {
    const params = new URLSearchParams();
    if (kindFilter !== "all") params.set("kind", kindFilter);
    if (search.trim()) params.set("search", search.trim());
    const res = await fetch(`/api/jobs?${params.toString()}`);
    const json = await res.json();
    if (res.ok) {
      setJobs(json.jobs ?? []);
      setApplications(json.applications ?? []);
    }
  }

  async function handleAnalyzeJob(jobId: string) {
    setAnalyzingJobId(jobId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/analyze`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not analyze job match.");
        return;
      }
      if (json.application) {
        setApplications((prev) => [
          json.application as JobApplication,
          ...prev.filter((a) => a.job_id !== jobId),
        ]);
      }
      setStatusMsg("Match breakdown & tailored cover note saved.");
    } catch {
      setErrorMsg("Network error while analyzing job.");
    } finally {
      setAnalyzingJobId(null);
    }
  }

  async function handleAddJob(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const payload =
        addMode === "manual"
          ? {
              mode: "manual",
              job: {
                kind: mKind,
                title: mTitle,
                company: mCompany,
                location: mLocation,
                required_skills: mSkills
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                min_qualification: mQual,
                stipend_or_ctc: mPay,
                description: mDesc,
              },
            }
          : { mode: "csv", csv: csvText };

      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not add job(s).");
        return;
      }
      setShowAddForm(false);
      setMTitle("");
      setMCompany("");
      setMSkills("");
      setMDesc("");
      setCsvText("");
      await refreshJobs();
      setStatusMsg(`Added ${json.imported?.length ?? 1} role(s) to your jobs feed.`);
    } catch {
      setErrorMsg("Network error while saving job.");
    } finally {
      setImporting(false);
    }
  }

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  async function handleRecommendProjects(e: React.FormEvent) {
    e.preventDefault();
    setRecommending(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/experience", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: goalInput, skill_level: skillLevel }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not recommend projects.");
        return;
      }
      const next = [...(json.projects as ExperienceProject[]), ...projects];
      setProjects(next);
      setActiveProjId(json.projects[0]?.id ?? null);
      setStatusMsg("Recommended new portfolio projects based on your profile.");
    } catch {
      setErrorMsg("Network error while recommending projects.");
    } finally {
      setRecommending(false);
    }
  }

  async function handleEvaluateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProjId) return;
    setEvaluating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/experience/${activeProjId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submission_notes: subNotes,
          submission_url: subUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not evaluate project.");
        return;
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjId ? (json.project as ExperienceProject) : p))
      );
      setStatusMsg("Project evaluated against criteria & portfolio documentation updated.");
    } catch {
      setErrorMsg("Network error while evaluating project.");
    } finally {
      setEvaluating(false);
    }
  }

  const visibleJobs = jobs.filter((j) => {
    if (kindFilter !== "all" && j.kind !== kindFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.required_skills.some((s) => s.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const comparedJobs = jobs.filter((j) => compareIds.includes(j.id));
  const activeProj = projects.find((p) => p.id === activeProjId) ?? null;

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Jobs &amp; Experience Builder</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Pluggable source: <span className="font-mono">{initialSourceName}</span> (no
            unauthorized scraping).
          </p>
        </div>

        <div
          role="tablist"
          className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-muted)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "jobs"}
            onClick={() => setTab("jobs")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "jobs"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Job Finder</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "experience"}
            onClick={() => setTab("experience")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "experience"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                : "text-[var(--text-muted)]"
            }`}
          >
            <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Experience Builder</span>
          </button>
        </div>
      </div>

      {statusMsg ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-medium"
        >
          {statusMsg}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)] font-medium"
        >
          {errorMsg}
        </div>
      ) : null}

      {tab === "jobs" ? (
        <div className="space-y-4">
          {/* Controls */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="h-4 w-4 absolute left-3 top-2.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, skill, or city (Chennai, Coimbatore...)"
                aria-label="Search jobs"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              aria-label="Filter role type"
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
            >
              <option value="all">All types</option>
              <option value="job">Jobs</option>
              <option value="internship">Internships</option>
              <option value="apprenticeship">Apprenticeships</option>
              <option value="assignment">Practice Assignments</option>
            </select>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add / Import CSV</span>
            </button>
          </div>

          {showAddForm ? (
            <form
              onSubmit={handleAddJob}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
            >
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAddMode("manual")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    addMode === "manual"
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "bg-[var(--surface-muted)]"
                  }`}
                >
                  Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode("csv")}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${
                    addMode === "csv"
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "bg-[var(--surface-muted)]"
                  }`}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>CSV Import</span>
                </button>
              </div>

              {addMode === "manual" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={mKind}
                    onChange={(e) =>
                      setMKind(
                        e.target.value as
                          | "job"
                          | "internship"
                          | "apprenticeship"
                          | "assignment"
                      )
                    }
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    <option value="job">Job</option>
                    <option value="internship">Internship</option>
                    <option value="apprenticeship">Apprenticeship</option>
                    <option value="assignment">Assignment</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    placeholder="Role title"
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={mCompany}
                    onChange={(e) => setMCompany(e.target.value)}
                    placeholder="Company name"
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={mLocation}
                    onChange={(e) => setMLocation(e.target.value)}
                    placeholder="Location"
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={mSkills}
                    onChange={(e) => setMSkills(e.target.value)}
                    placeholder="Required skills (comma-separated)"
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={mPay}
                    onChange={(e) => setMPay(e.target.value)}
                    placeholder="Stipend / CTC (optional)"
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={mQual}
                    onChange={(e) => setMQual(e.target.value)}
                    placeholder="Minimum qualification"
                    className="sm:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={mDesc}
                    onChange={(e) => setMDesc(e.target.value)}
                    placeholder="Role description"
                    className="sm:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Columns:{" "}
                    <code>
                      kind,title,company,location,is_remote,min_qualification,required_skills,stipend_or_ctc,description
                    </code>{" "}
                    (separate multiple skills with <code>|</code>).
                  </p>
                  <textarea
                    rows={4}
                    required
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={`kind,title,company,location,is_remote,min_qualification,required_skills,stipend_or_ctc,description\njob,Junior QA Tester,Zoho Partner Co,Chennai,false,Any Graduate,Manual Testing|SQL,3.2 LPA,Test web forms`}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-mono"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={importing}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
              >
                {importing ? "Saving..." : "Save to Jobs Feed"}
              </button>
            </form>
          ) : null}

          {/* Side-by-side comparison */}
          {comparedJobs.length === 2 ? (
            <section className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Columns2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Side-by-Side Comparison</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="text-xs underline text-[var(--text-muted)]"
                >
                  Clear
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {comparedJobs.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5"
                  >
                    <div className="font-semibold text-sm">{j.title}</div>
                    <div className="text-[var(--text-muted)]">
                      {j.company} · {j.location}
                    </div>
                    <div>
                      <strong>Skill Match:</strong> {j.match.matchPercent}%
                    </div>
                    <div>
                      <strong>Matched:</strong>{" "}
                      {j.match.matchedSkills.join(", ") || "None yet"}
                    </div>
                    <div>
                      <strong>Missing:</strong>{" "}
                      {j.match.missingSkills.join(", ") || "None"}
                    </div>
                    <div>
                      <strong>Qualification:</strong> {j.min_qualification || "Not specified"}
                    </div>
                    <div>
                      <strong>Pay / Stipend:</strong> {j.stipend_or_ctc || "Not listed"}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Jobs List */}
          <div className="space-y-3">
            {visibleJobs.map((job) => {
              const app = applications.find((a) => a.job_id === job.id);
              const isComparing = compareIds.includes(job.id);
              return (
                <article
                  key={job.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold">{job.title}</h2>
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                          {job.kind}
                        </span>
                        <span className="rounded-full border border-[var(--accent)]/40 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                          {job.match.matchPercent}% skill overlap
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        {job.company} · {job.location}
                        {job.is_remote ? " (Remote)" : ""}
                        {job.stipend_or_ctc ? ` · ${job.stipend_or_ctc}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCompare(job.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          isComparing
                            ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                            : "border-[var(--border)]"
                        }`}
                      >
                        {isComparing ? "Selected to Compare" : "Compare"}
                      </button>
                      <button
                        type="button"
                        disabled={analyzingJobId === job.id}
                        onClick={() => void handleAnalyzeJob(job.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {analyzingJobId === job.id
                            ? "Checking..."
                            : "Eligibility & Cover Note"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {job.description ? (
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {job.description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Matched: {job.match.matchedSkills.join(", ") || "None yet"}
                    </span>
                    {job.match.missingSkills.length > 0 ? (
                      <span className="text-amber-600 dark:text-amber-400">
                        · Missing: {job.match.missingSkills.join(", ")}
                      </span>
                    ) : null}
                  </div>

                  {app?.match_summary ? (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-xs">
                      <div className="font-semibold">Evidence &amp; Eligibility Check</div>
                      <p>{app.match_summary.match_summary}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <span className="font-semibold">Eligibility met:</span>
                          <ul className="list-disc pl-4 text-[var(--text-muted)]">
                            {app.match_summary.eligibility_met.map((e, i) => (
                              <li key={i}>{e}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <span className="font-semibold">Missed / Gaps:</span>
                          <ul className="list-disc pl-4 text-[var(--text-muted)]">
                            {app.match_summary.eligibility_missed.map((e, i) => (
                              <li key={i}>{e}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      {app.match_summary.alternative_careers?.length > 0 ? (
                        <div>
                          <span className="font-semibold">Alternative careers to consider: </span>
                          <span>{app.match_summary.alternative_careers.join(", ")}</span>
                        </div>
                      ) : null}
                      <div>
                        <div className="font-semibold mb-1">Tailored Cover Note Draft:</div>
                        <p className="whitespace-pre-wrap rounded-lg bg-[var(--surface-muted)] p-2.5 text-[11px]">
                          {app.cover_note}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        /* Experience Builder Tab */
        <div className="space-y-4">
          <form
            onSubmit={handleRecommendProjects}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold">
              Recommend Portfolio Projects by Goal &amp; Skill Level
            </h2>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder="Target role or goal (e.g., Backend Developer / Data Analyst)"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <select
                value={skillLevel}
                onChange={(e) =>
                  setSkillLevel(
                    e.target.value as "beginner" | "intermediate" | "advanced"
                  )
                }
                aria-label="Skill level"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
              <button
                type="submit"
                disabled={recommending}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
              >
                {recommending ? "Generating..." : "Recommend Projects"}
              </button>
            </div>
          </form>

          {projects.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--text-muted)]">
              No experience projects yet. Generate project ideas above, then submit your work
              for criteria-based feedback and portfolio documentation.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Your Projects &amp; Portfolio</h3>
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActiveProjId(p.id);
                      setSubNotes(p.submission_notes || "");
                      setSubUrl(p.submission_url || "");
                    }}
                    className={`w-full text-left rounded-xl border p-3 text-xs space-y-1 ${
                      p.id === activeProjId
                        ? "border-[var(--accent)] bg-[var(--accent)]/10"
                        : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                  >
                    <div className="font-semibold text-sm">{p.title}</div>
                    <div className="text-[var(--text-muted)] capitalize">
                      {p.skill_level} · {p.status}
                    </div>
                  </button>
                ))}
              </div>

              {activeProj ? (
                <div className="lg:col-span-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-base font-semibold">{activeProj.title}</h3>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      {activeProj.goal_alignment}
                    </p>
                  </div>

                  <div className="text-xs space-y-1">
                    <div className="font-semibold">Evaluation Criteria:</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-muted)]">
                      {activeProj.criteria.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>

                  <form onSubmit={handleEvaluateProject} className="space-y-3 pt-2 border-t border-[var(--border)]">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">
                        GitHub / Demo URL (optional)
                      </label>
                      <input
                        type="text"
                        value={subUrl}
                        onChange={(e) => setSubUrl(e.target.value)}
                        placeholder="https://github.com/..."
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">
                        What did you build &amp; test? (max {MAX_TEXT_INPUT_CHARS.toLocaleString()} chars)
                      </label>
                      <textarea
                        rows={4}
                        required
                        value={subNotes}
                        onChange={(e) => setSubNotes(e.target.value)}
                        placeholder="Explain your implementation, architecture, and what works..."
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={evaluating}
                      className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
                    >
                      {evaluating ? "Evaluating..." : "Evaluate & Document Project"}
                    </button>
                  </form>

                  {activeProj.evaluation ? (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                        <span>
                          {activeProj.evaluation.ready_for_portfolio
                            ? "Portfolio Ready"
                            : "Needs Revision"}
                        </span>
                      </div>
                      <p>{activeProj.evaluation.honest_feedback}</p>
                      {activeProj.evaluation.missing_criteria.length > 0 ? (
                        <div>
                          <span className="font-semibold">Still missing: </span>
                          <span>{activeProj.evaluation.missing_criteria.join("; ")}</span>
                        </div>
                      ) : null}
                      <div>
                        <div className="font-semibold mb-1">Portfolio Documentation:</div>
                        <p className="whitespace-pre-wrap rounded-lg bg-[var(--surface-muted)] p-2.5 text-[11px]">
                          {activeProj.documentation}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
