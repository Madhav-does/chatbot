"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import {
  MAX_TEXT_INPUT_CHARS,
  validateResumeFilePrecheck,
} from "@/lib/constants";
import type {
  ProfileProposal,
  ResumeContent,
  ResumeRecord,
} from "@/lib/types/domain";
import { ProposalCard } from "@/components/ProposalCard";

type ResumeWithUrl = ResumeRecord & { source_file_url?: string | null };

export function ResumesWorkspace({
  initialResumes,
  initialProposals,
}: {
  initialResumes: ResumeWithUrl[];
  initialProposals: ProfileProposal[];
}) {
  const [resumes, setResumes] = useState<ResumeWithUrl[]>(initialResumes);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialResumes[0]?.id ?? null
  );
  const [proposals, setProposals] = useState<ProfileProposal[]>(initialProposals);

  // Create / Upload state
  const [newTitle, setNewTitle] = useState("");
  const [newRoleTarget, setNewRoleTarget] = useState("Software Trainee");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStage, setUploadStage] = useState<
    "idle" | "selected" | "uploading" | "parsing" | "success" | "error"
  >("idle");
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);

  // ATS + JD check state (stored per resume ID so switching or re-running never locks the input)
  const [jdByResumeId, setJdByResumeId] = useState<Record<string, string>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!confirmDeleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) {
        setConfirmDeleteTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDeleteTarget, deleting]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const jdText = selectedId ? jdByResumeId[selectedId] ?? "" : "";
  function setJdText(value: string) {
    if (!selectedId) return;
    setJdByResumeId((prev) => ({ ...prev, [selectedId]: value }));
  }

  const selected = resumes.find((r) => r.id === selectedId) ?? null;

  async function refreshResumes(selectId?: string) {
    const res = await fetch("/api/resumes");
    const json = await res.json();
    if (res.ok && Array.isArray(json.resumes)) {
      setResumes(json.resumes);
      if (selectId) setSelectedId(selectId);
      else if (json.resumes.length > 0 && !selectedId) {
        setSelectedId(json.resumes[0].id);
      }
    }
  }

  function handleFileSelected(file: File | null) {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!file) {
      setUploadFile(null);
      setUploadStage("idle");
      return;
    }
    const precheck = validateResumeFilePrecheck(file);
    if (!precheck.ok) {
      setUploadFile(null);
      setUploadStage("error");
      setErrorMsg(precheck.error);
      return;
    }
    setUploadFile(file);
    setUploadStage("selected");
  }

  async function runUpload() {
    if (!uploadFile || uploading) {
      if (!uploadFile) {
        setErrorMsg("Please select a PDF, DOCX, JPG, PNG, or TXT file first.");
      }
      return;
    }

    setUploading(true);
    setUploadStage("uploading");
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("role_target", newRoleTarget || "General / Master");
      formData.append("is_master", String(resumes.length === 0));

      setUploadStage("parsing");
      const res = await fetch("/api/resumes/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.resume) {
        setUploadStage("error");
        setErrorMsg(json?.error ?? "Could not parse uploaded file. Please try again.");
        return;
      }

      if (json.proposal) {
        setProposals((prev) => [json.proposal as ProfileProposal, ...prev]);
      }
      setUploadFile(null);
      setUploadStage("success");
      await refreshResumes(json.resume.id);
      setStatusMsg(
        "Resume uploaded and parsed! Review the extracted profile suggestion below before saving it to your Master Profile."
      );
    } catch {
      setUploadStage("error");
      setErrorMsg("Network error while uploading resume. Click Retry Upload to try again.");
    } finally {
      setUploading(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    await runUpload();
  }

  async function handleCreateFromProfile(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/resumes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim() || `${newRoleTarget || "Master"} Resume`,
          role_target: newRoleTarget.trim() || "General / Master",
          is_master: resumes.length === 0,
          from_profile: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not create resume.");
        return;
      }
      setNewTitle("");
      await refreshResumes(json.resume.id);
      setStatusMsg("Created resume draft from your Candidate Profile.");
    } catch {
      setErrorMsg("Network error while creating resume.");
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateSelected(
    patch: Partial<{
      title: string;
      role_target: string;
      is_master: boolean;
      content: ResumeContent;
    }>
  ) {
    if (!selected) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch(`/api/resumes/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not save resume changes.");
        return;
      }
      await refreshResumes(selected.id);
      setStatusMsg("Resume saved.");
    } catch {
      setErrorMsg("Network error while saving resume.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/resumes/${id}`, { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Could not delete resume.");
        return;
      }
      const remaining = resumes.filter((r) => r.id !== id);
      setResumes(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setConfirmDeleteTarget(null);
      setStatusMsg("Resume deleted.");
    } catch {
      setErrorMsg("Network error while deleting resume.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleAnalyzeAts() {
    if (!selected) return;
    if (jdText.length > MAX_TEXT_INPUT_CHARS) {
      setErrorMsg(
        `Job description must be ${MAX_TEXT_INPUT_CHARS.toLocaleString()} characters or fewer.`
      );
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch(`/api/resumes/${selected.id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_description: jdText }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "ATS check failed.");
        return;
      }
      await refreshResumes(selected.id);
      setStatusMsg("ATS compatibility and job description check completed.");
    } catch {
      setErrorMsg("Network error while checking ATS compatibility.");
    } finally {
      setAnalyzing(false);
    }
  }

  function updateContentField<K extends keyof ResumeContent>(
    key: K,
    value: ResumeContent[K]
  ) {
    if (!selected) return;
    setResumes((prev) =>
      prev.map((r) =>
        r.id === selected.id ? { ...r, content: { ...r.content, [key]: value } } : r
      )
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-6 py-5 space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Resume Assistant</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Upload PDF, DOCX, JPG/PNG, or TXT resumes, keep one Master Resume plus role-specific
          versions, run ATS &amp; JD checks, and export as PDF or DOCX.
        </p>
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

      {proposals.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Extracted Profile Facts (Needs Your OK)</h2>
          {proposals.map((p) => (
            <ProposalCard
              key={p.id}
              proposal={p}
              onResolved={(updated) =>
                setProposals((prev) => prev.filter((x) => x.id !== updated.id))
              }
            />
          ))}
        </section>
      ) : null}

      {/* Upload & Create Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <form
          onSubmit={handleUpload}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Upload Existing Resume</span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Supports PDF, DOCX, JPG, JPEG, PNG, TXT (max 5 MB). For old .DOC files, save as
            .DOCX or .PDF first.
          </p>
          <input
            type="file"
            accept=".pdf,.docx,.doc,.jpg,.jpeg,.png,.txt"
            onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
            aria-label="Choose resume file"
            className="block w-full text-xs file:mr-3 file:rounded-lg file:border file:border-[var(--border)] file:bg-[var(--surface-muted)] file:px-3 file:py-1.5 file:text-xs file:font-medium"
          />
          {uploadFile ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Ready: <span className="font-medium text-[var(--text)]">{uploadFile.name}</span> (
              {Math.max(1, Math.round(uploadFile.size / 1024))} KB)
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={uploading || !uploadFile}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {uploadStage === "uploading"
                  ? "Uploading file…"
                  : uploadStage === "parsing"
                  ? "Reading & parsing…"
                  : uploadStage === "error" && uploadFile
                  ? "Retry Upload & Parse"
                  : "Upload & Parse"}
              </span>
            </button>
          </div>
        </form>

        <form
          onSubmit={handleCreateFromProfile}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Plus className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Create Version from Profile</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Version title (e.g. Data Analyst v1)"
              aria-label="Resume title"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newRoleTarget}
              onChange={(e) => setNewRoleTarget(e.target.value)}
              placeholder="Target role"
              aria-label="Target role"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{creating ? "Creating..." : "Create From Profile"}</span>
          </button>
        </form>
      </div>

      {/* Resume Versions & Editor */}
      {resumes.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--text-muted)]">
          No resumes yet. Upload your resume above or create one from your Candidate Profile.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Versions List */}
          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Saved Versions ({resumes.length})</h2>
            {resumes.map((r) => (
              <div
                key={r.id}
                className={`rounded-xl border p-3 text-xs space-y-1.5 transition-colors ${
                  r.id === selectedId
                    ? "border-[var(--accent)] bg-[var(--accent)]/10"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className="text-left font-semibold text-sm flex-1 truncate"
                  >
                    {r.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${r.title}`}
                    onClick={() => setConfirmDeleteTarget({ id: r.id, title: r.title })}
                    className="text-[var(--text-muted)] hover:text-[var(--danger)] p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <span>Role: {r.role_target}</span>
                  {r.is_master ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] px-2 py-0.5 text-[10px] font-semibold">
                      <Star className="h-2.5 w-2.5" aria-hidden="true" />
                      Master
                    </span>
                  ) : null}
                  {r.ats_score !== null ? (
                    <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold">
                      ATS: {r.ats_score}/100
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {/* Selected Resume Editor + ATS + Export */}
          {selected ? (
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    <h2 className="text-base font-semibold">{selected.title}</h2>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!selected.is_master ? (
                      <button
                        type="button"
                        onClick={() => void handleUpdateSelected({ is_master: true })}
                        className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                      >
                        Set as Master
                      </button>
                    ) : null}
                    <a
                      href={`/api/resumes/${selected.id}/export?format=pdf`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Export PDF</span>
                    </a>
                    <a
                      href={`/api/resumes/${selected.id}/export?format=docx`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Export DOCX</span>
                    </a>
                  </div>
                </div>

                {selected.source_file_url ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Original file:{" "}
                    <a
                      href={selected.source_file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-[var(--accent)]"
                    >
                      {selected.source_file_name} (private signed link)
                    </a>
                  </p>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium">Full Name</label>
                    <input
                      type="text"
                      value={selected.content.full_name}
                      onChange={(e) => updateContentField("full_name", e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium">Headline</label>
                    <input
                      type="text"
                      value={selected.content.headline}
                      onChange={(e) => updateContentField("headline", e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium">Summary</label>
                  <textarea
                    rows={3}
                    value={selected.content.summary}
                    onChange={(e) => updateContentField("summary", e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium">
                    Skills (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={selected.content.skills.join(", ")}
                    onChange={(e) =>
                      updateContentField(
                        "skills",
                        e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean)
                      )
                    }
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleUpdateSelected({ content: selected.content })
                  }
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Edits"}
                </button>
              </div>

              {/* ATS Check & JD Comparison */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold">
                    ATS Check &amp; Job Description Comparison
                  </h3>
                </div>
                <textarea
                  rows={4}
                  value={jdText}
                  onChange={(e) => setJdText(e.target.value)}
                  placeholder="Optional: Paste a Job Description here to check missing skills and tailor suggestions..."
                  aria-label="Job description for comparison"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {jdText.length.toLocaleString()} / {MAX_TEXT_INPUT_CHARS.toLocaleString()} chars
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {jdText.trim().length > 0 && (
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() => setJdText("")}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium hover:bg-[var(--surface-hover)] disabled:opacity-50"
                      >
                        Clear JD
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleAnalyzeAts()}
                      className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {analyzing
                        ? "Checking..."
                        : selected.ats_feedback
                        ? "Re-run ATS & JD Check"
                        : "Run ATS & JD Check"}
                    </button>
                  </div>
                </div>

                {selected.ats_feedback ? (
                  <div className="space-y-3 pt-3 border-t border-[var(--border)] text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                        <span>ATS Score: {selected.ats_feedback.ats_score}/100</span>
                        {typeof selected.ats_feedback.keyword_coverage_percent === "number" && (
                          <span className="rounded-full bg-[var(--bg)] border border-[var(--border)] px-2 py-0.5 text-[11px] font-medium">
                            Keyword match: {Math.round(selected.ats_feedback.keyword_coverage_percent)}%
                          </span>
                        )}
                      </div>
                      {selected.ats_feedback.analyzed_at && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Checked{" "}
                          {selected.ats_feedback.analyzed_resume_title || selected.title}
                        </span>
                      )}
                    </div>

                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-[11px] text-[var(--text-muted)] space-y-1">
                      <div>
                        <strong>Analysed against:</strong>{" "}
                        {selected.ats_feedback.analyzed_job_description_excerpt
                          ? `"${selected.ats_feedback.analyzed_job_description_excerpt}${
                              selected.ats_feedback.analyzed_job_description_excerpt.length >= 240
                                ? "..."
                                : ""
                            }"`
                          : `General ATS readiness for ${selected.role_target}`}
                      </div>
                      <div>
                        ATS scores are estimates to help you spot gaps and wording issues — they do not guarantee passing any employer&apos;s screening software.
                      </div>
                    </div>

                    <p className="text-[var(--text-muted)]">
                      {selected.ats_feedback.summary_verdict}
                    </p>

                    {selected.ats_feedback.matching_skills &&
                    selected.ats_feedback.matching_skills.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1 text-emerald-700 dark:text-emerald-300">
                          Matching skills
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.ats_feedback.matching_skills.map((skill, idx) => (
                            <span
                              key={idx}
                              className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-800 dark:text-emerald-200"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {selected.ats_feedback.missing_required_skills &&
                    selected.ats_feedback.missing_required_skills.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1 text-amber-700 dark:text-amber-300">
                          Missing required skills (check if you have these, or plan to learn them)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.ats_feedback.missing_required_skills.map((skill, idx) => (
                            <span
                              key={idx}
                              className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-800 dark:text-amber-200"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {selected.ats_feedback.missing_preferred_skills &&
                    selected.ats_feedback.missing_preferred_skills.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1">Missing preferred / nice-to-have skills</div>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.ats_feedback.missing_preferred_skills.map((skill, idx) => (
                            <span
                              key={idx}
                              className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {selected.ats_feedback.experience_gaps &&
                    selected.ats_feedback.experience_gaps.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1">Experience gaps</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-muted)]">
                          {selected.ats_feedback.experience_gaps.map((gap, i) => (
                            <li key={i}>{gap}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {selected.ats_feedback.formatting_issues &&
                    selected.ats_feedback.formatting_issues.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1">Formatting &amp; readability notes</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-muted)]">
                          {selected.ats_feedback.formatting_issues.map((issue, i) => (
                            <li key={i}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {selected.ats_feedback.missing_keywords_or_skills.length > 0 ? (
                      <div>
                        <span className="font-semibold">Other missing keywords: </span>
                        <span className="text-[var(--text-muted)]">
                          {selected.ats_feedback.missing_keywords_or_skills.join(", ")}
                        </span>
                      </div>
                    ) : null}

                    {selected.ats_feedback.weak_lines_rewritten.length > 0 ? (
                      <div className="space-y-2">
                        <div className="font-semibold">Stronger achievement rewrites:</div>
                        {selected.ats_feedback.weak_lines_rewritten.map((item, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-1"
                          >
                            <div className="text-[var(--text-muted)]">
                              Before: {item.original}
                            </div>
                            <div className="font-medium">After: {item.improved}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Why: {item.why}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {selected.ats_feedback.recommended_improvements.length > 0 ? (
                      <div>
                        <div className="font-semibold mb-1">Next improvements:</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-muted)]">
                          {selected.ats_feedback.recommended_improvements.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-resume-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            if (!deleting) setConfirmDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-resume-title" className="text-base font-semibold">
              Delete this resume?
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Are you sure you want to delete &ldquo;{confirmDeleteTarget.title}&rdquo;? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteTarget(null)}
                className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete(confirmDeleteTarget.id)}
                className="rounded-xl bg-[var(--danger)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Resume"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
