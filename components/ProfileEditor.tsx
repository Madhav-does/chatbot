"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CheckCircle2,
  Code2,
  FolderGit2,
  GraduationCap,
  Plus,
  Save,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { calculateProfileCompletion } from "@/lib/profile/completion";
import type {
  FullCandidateProfile,
  ProfileProposal,
} from "@/lib/types/domain";
import { ProposalCard } from "@/components/ProposalCard";

type ProfileEditorProps = {
  initialProfile: FullCandidateProfile;
  initialPendingProposals: ProfileProposal[];
  resumeCount?: number;
};

export function ProfileEditor({
  initialProfile,
  initialPendingProposals,
  resumeCount = 0,
}: ProfileEditorProps) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [pendingProposals, setPendingProposals] = useState(initialPendingProposals);
  const completion = calculateProfileCompletion(profile, resumeCount);

  // Core fields state
  const [fullName, setFullName] = useState(profile.core.full_name);
  const [city, setCity] = useState(profile.core.city);
  const [stateVal, setStateVal] = useState(profile.core.state);
  const [headline, setHeadline] = useState(profile.core.headline);
  const [summary, setSummary] = useState(profile.core.summary);
  const [careerGoals, setCareerGoals] = useState(profile.core.career_goals);
  const [targetRolesInput, setTargetRolesInput] = useState(
    profile.core.target_roles.join(", ")
  );
  const [preferredLocsInput, setPreferredLocsInput] = useState(
    profile.core.preferred_locations.join(", ")
  );
  const [languagesInput, setLanguagesInput] = useState(
    (profile.core.languages_known ?? []).map((l) => l.language).join(", ")
  );

  // Add item forms
  const [eduDegree, setEduDegree] = useState("");
  const [eduField, setEduField] = useState("");
  const [eduInstitution, setEduInstitution] = useState("");
  const [eduYear, setEduYear] = useState("");
  const [eduGrade, setEduGrade] = useState("");

  const [skillName, setSkillName] = useState("");
  const [skillCategory, setSkillCategory] = useState<
    "technical" | "tool" | "soft" | "domain" | "language"
  >("technical");
  const [skillProficiency, setSkillProficiency] = useState<
    "beginner" | "intermediate" | "advanced"
  >("beginner");

  const [expKind, setExpKind] = useState<
    "internship" | "work" | "apprenticeship" | "volunteer"
  >("internship");
  const [expTitle, setExpTitle] = useState("");
  const [expOrg, setExpOrg] = useState("");
  const [expDesc, setExpDesc] = useState("");

  const [projTitle, setProjTitle] = useState("");
  const [projTech, setProjTech] = useState("");
  const [projSummary, setProjSummary] = useState("");

  const [savingCore, setSavingCore] = useState(false);
  const [addingSection, setAddingSection] = useState<string | null>(null);
  const [assistingBio, setAssistingBio] = useState(false);
  const [bioSuggestions, setBioSuggestions] = useState<{
    headlines: string[];
    summaries: string[];
    notes: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleAssistBio() {
    setAssistingBio(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/profile/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_role: targetRolesInput.split(",")[0]?.trim() || "" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not generate headline suggestions.");
        return;
      }
      setBioSuggestions(json.suggestions);
    } catch {
      setErrorMsg("Network error while generating bio suggestions.");
    } finally {
      setAssistingBio(false);
    }
  }

  async function refreshProfileFromServer() {
    const res = await fetch("/api/profile");
    const json = await res.json();
    if (res.ok && json.profile) {
      setProfile(json.profile);
      setPendingProposals(json.pendingProposals ?? []);
      setFullName(json.profile.core.full_name);
      setCity(json.profile.core.city);
      setStateVal(json.profile.core.state);
      setHeadline(json.profile.core.headline);
      setSummary(json.profile.core.summary);
      setCareerGoals(json.profile.core.career_goals);
      setTargetRolesInput(json.profile.core.target_roles.join(", "));
      setPreferredLocsInput(json.profile.core.preferred_locations.join(", "));
      setLanguagesInput(
        (json.profile.core.languages_known ?? [])
          .map((l: { language: string }) => l.language)
          .join(", ")
      );
    }
  }

  async function handleSaveCore(e: React.FormEvent) {
    e.preventDefault();
    setSavingCore(true);
    setStatusMsg(null);
    setErrorMsg(null);

    const parseCsv = (val: string) =>
      val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const languages_known = parseCsv(languagesInput).map((lang) => ({
      language: lang,
      proficiency: "Conversational" as const,
    }));

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          city,
          state: stateVal,
          headline,
          summary,
          career_goals: careerGoals,
          target_roles: parseCsv(targetRolesInput),
          preferred_locations: parseCsv(preferredLocsInput),
          languages_known,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not save profile.");
        return;
      }
      setStatusMsg("Candidate Profile saved.");
      router.refresh();
    } catch {
      setErrorMsg("Network error while saving profile.");
    } finally {
      setSavingCore(false);
    }
  }

  async function addItem(
    section: "education" | "skill" | "experience" | "project",
    data: Record<string, unknown>,
    onClear: () => void
  ) {
    setAddingSection(section);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/profile/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, data }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? `Could not add ${section}.`);
        return;
      }
      onClear();
      await refreshProfileFromServer();
      setStatusMsg(`Added ${section} to your profile.`);
    } catch {
      setErrorMsg(`Network error while adding ${section}.`);
    } finally {
      setAddingSection(null);
    }
  }

  async function deleteItem(
    section: "education" | "skill" | "experience" | "project",
    id: string
  ) {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/profile/items", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setErrorMsg(json?.error ?? "Could not remove item.");
        return;
      }
      await refreshProfileFromServer();
    } catch {
      setErrorMsg("Network error while deleting item.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-6 py-5 space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Candidate Profile (Master Record)</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Every module reads from this record. AI suggestions wait for your approval before saving.
        </p>
      </div>

      {/* Optional Profile Strength Indicator */}
      <section
        aria-label="Profile strength"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">
            Your profile is {completion.percent}% complete.
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {completion.completedCount} of {completion.totalCount} sections ready (optional)
          </span>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {completion.missingSections.length > 0
            ? `Add your ${completion.missingSections
                .slice(0, 2)
                .map((s) => s.label.toLowerCase())
                .join(" and ")} to get better career recommendations — or skip and explore anytime.`
            : "Your core sections look well filled out. Keep updating as you learn new skills or build projects."}
        </p>

        <div
          role="progressbar"
          aria-valuenow={completion.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Profile completion progress"
          className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
        >
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${completion.percent}%` }}
          />
        </div>

        {completion.missingSections.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[var(--text-muted)]">Still optional to add:</span>
            {completion.missingSections.map((sec) =>
              sec.href.startsWith("/resumes") ? (
                <Link
                  key={sec.key}
                  href="/resumes"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{sec.label}</span>
                </Link>
              ) : (
                <a
                  key={sec.key}
                  href={`#section-${sec.key}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{sec.label}</span>
                </a>
              )
            )}
          </div>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Great! All 5 profile sections are populated.</span>
          </p>
        )}

        <p className="text-[11px] text-[var(--text-muted)]">
          Filling your profile helps Candidate AI personalize advice, but you can always chat,
          explore paths, and use tools without completing every section.
        </p>
      </section>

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

      {pendingProposals.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold">Pending AI Profile Suggestions</h2>
          {pendingProposals.map((p) => (
            <ProposalCard
              key={p.id}
              proposal={p}
              onResolved={async () => {
                await refreshProfileFromServer();
              }}
            />
          ))}
        </section>
      ) : null}

      {/* Core & Goals */}
      <form
        id="section-basic"
        onSubmit={handleSaveCore}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Basic Info & Career Goals</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="p-name" className="block text-xs font-medium">
              Full name
            </label>
            <input
              id="p-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Priya Ramanathan"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-headline" className="block text-xs font-medium">
              Headline
            </label>
            <input
              id="p-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g., B.E. CSE Fresher | Python & SQL"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-city" className="block text-xs font-medium">
              City
            </label>
            <input
              id="p-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Coimbatore / Chennai / Madurai"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-state" className="block text-xs font-medium">
              State
            </label>
            <input
              id="p-state"
              type="text"
              value={stateVal}
              onChange={(e) => setStateVal(e.target.value)}
              placeholder="Tamil Nadu"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-roles" className="block text-xs font-medium">
              Target roles (comma-separated)
            </label>
            <input
              id="p-roles"
              type="text"
              value={targetRolesInput}
              onChange={(e) => setTargetRolesInput(e.target.value)}
              placeholder="Software Trainee, Data Analyst"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-locs" className="block text-xs font-medium">
              Preferred job locations (comma-separated)
            </label>
            <input
              id="p-locs"
              type="text"
              value={preferredLocsInput}
              onChange={(e) => setPreferredLocsInput(e.target.value)}
              placeholder="Chennai, Bengaluru, Coimbatore"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="p-langs" className="block text-xs font-medium">
            Languages known (comma-separated)
          </label>
          <input
            id="p-langs"
            type="text"
            value={languagesInput}
            onChange={(e) => setLanguagesInput(e.target.value)}
            placeholder="Tamil, English"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="p-goals" className="block text-xs font-medium">
            Career goals
          </label>
          <textarea
            id="p-goals"
            rows={2}
            value={careerGoals}
            onChange={(e) => setCareerGoals(e.target.value)}
            placeholder="What kind of role or career path are you aiming for?"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="p-summary" className="block text-xs font-medium">
            Short bio / summary
          </label>
          <textarea
            id="p-summary"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="A brief summary of your background and strengths."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2.5 items-center">
          <button
            type="submit"
            disabled={savingCore}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{savingCore ? "Saving..." : "Save Basic Info"}</span>
          </button>

          <button
            type="button"
            disabled={assistingBio}
            onClick={() => void handleAssistBio()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs font-semibold hover:bg-[var(--border)]/50 disabled:opacity-60 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>
              {assistingBio
                ? "Drafting..."
                : "Suggest Professional Headlines & Bio"}
            </span>
          </button>
        </div>

        {bioSuggestions ? (
          <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg)] p-3.5 space-y-3 text-xs">
            <div className="font-semibold text-[var(--accent)]">
              Professional Profile Assistant Suggestions
            </div>
            <p className="text-[var(--text-muted)]">{bioSuggestions.notes}</p>
            <div className="space-y-1.5">
              <div className="font-semibold">Headlines (click to apply):</div>
              {bioSuggestions.headlines.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setHeadline(h)}
                  className="block w-full text-left rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 hover:border-[var(--accent)]"
                >
                  {h}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold">Summaries (click to apply):</div>
              {bioSuggestions.summaries.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSummary(s)}
                  className="block w-full text-left rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 hover:border-[var(--accent)]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>

      {/* Education */}
      <section
        id="section-education"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Education</h2>
        </div>

        {profile.education.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No education entries added yet.</p>
        ) : (
          <ul className="space-y-2">
            {profile.education.map((edu) => (
              <li
                key={edu.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
              >
                <div>
                  <div className="font-medium">
                    {edu.degree}
                    {edu.field_of_study ? ` — ${edu.field_of_study}` : ""}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {edu.institution}
                    {edu.end_year ? ` (${edu.end_year})` : ""}
                    {edu.grade_or_cgpa ? ` · ${edu.grade_or_cgpa}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${edu.degree}`}
                  onClick={() => void deleteItem("education", edu.id)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addItem(
              "education",
              {
                degree: eduDegree,
                field_of_study: eduField,
                institution: eduInstitution,
                end_year: eduYear,
                grade_or_cgpa: eduGrade,
              },
              () => {
                setEduDegree("");
                setEduField("");
                setEduInstitution("");
                setEduYear("");
                setEduGrade("");
              }
            );
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border)]"
        >
          <input
            type="text"
            required
            value={eduDegree}
            onChange={(e) => setEduDegree(e.target.value)}
            placeholder="Degree (e.g., B.E. / B.Sc)"
            aria-label="Degree"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={eduField}
            onChange={(e) => setEduField(e.target.value)}
            placeholder="Branch / Major (e.g., Computer Science)"
            aria-label="Field of study"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={eduInstitution}
            onChange={(e) => setEduInstitution(e.target.value)}
            placeholder="College / University"
            aria-label="Institution"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={eduYear}
              onChange={(e) => setEduYear(e.target.value)}
              placeholder="Year (2026)"
              aria-label="Graduation year"
              className="w-1/2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={eduGrade}
              onChange={(e) => setEduGrade(e.target.value)}
              placeholder="CGPA / %"
              aria-label="CGPA or percentage"
              className="w-1/2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={addingSection === "education"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Education</span>
            </button>
          </div>
        </form>
      </section>

      {/* Skills */}
      <section
        id="section-skills"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Skills</h2>
        </div>

        {profile.skills.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No skills added yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((skill) => (
              <span
                key={skill.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs"
              >
                <span className="font-medium">{skill.name}</span>
                <span className="text-[var(--text-muted)]">({skill.proficiency})</span>
                <button
                  type="button"
                  aria-label={`Remove skill ${skill.name}`}
                  onClick={() => void deleteItem("skill", skill.id)}
                  className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addItem(
              "skill",
              {
                name: skillName,
                category: skillCategory,
                proficiency: skillProficiency,
                source: "user",
              },
              () => setSkillName("")
            );
          }}
          className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--border)]"
        >
          <input
            type="text"
            required
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
            placeholder="Skill name (e.g., Python, Excel, Tally)"
            aria-label="Skill name"
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <select
            value={skillCategory}
            onChange={(e) =>
              setSkillCategory(
                e.target.value as "technical" | "tool" | "soft" | "domain" | "language"
              )
            }
            aria-label="Skill category"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="technical">Technical</option>
            <option value="tool">Tool</option>
            <option value="domain">Domain</option>
            <option value="soft">Soft skill</option>
            <option value="language">Language</option>
          </select>
          <select
            value={skillProficiency}
            onChange={(e) =>
              setSkillProficiency(
                e.target.value as "beginner" | "intermediate" | "advanced"
              )
            }
            aria-label="Skill proficiency"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <button
            type="submit"
            disabled={addingSection === "skill"}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </form>
      </section>

      {/* Internships & Experience */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Internships & Work Experience</h2>
        </div>

        {profile.experiences.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            No internships or work experience added yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {profile.experiences.map((exp) => (
              <li
                key={exp.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
              >
                <div>
                  <div className="font-medium">
                    {exp.title} — {exp.organization}{" "}
                    <span className="text-xs text-[var(--text-muted)]">({exp.kind})</span>
                  </div>
                  {exp.description ? (
                    <p className="text-xs text-[var(--text-muted)] mt-1">{exp.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${exp.title}`}
                  onClick={() => void deleteItem("experience", exp.id)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addItem(
              "experience",
              {
                kind: expKind,
                title: expTitle,
                organization: expOrg,
                description: expDesc,
              },
              () => {
                setExpTitle("");
                setExpOrg("");
                setExpDesc("");
              }
            );
          }}
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[var(--border)]"
        >
          <select
            value={expKind}
            onChange={(e) =>
              setExpKind(
                e.target.value as "internship" | "work" | "apprenticeship" | "volunteer"
              )
            }
            aria-label="Experience type"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="internship">Internship</option>
            <option value="work">Full-time / Part-time</option>
            <option value="apprenticeship">Apprenticeship</option>
            <option value="volunteer">Volunteer</option>
          </select>
          <input
            type="text"
            required
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder="Role title"
            aria-label="Role title"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={expOrg}
            onChange={(e) => setExpOrg(e.target.value)}
            placeholder="Company / Organization"
            aria-label="Organization"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={expDesc}
            onChange={(e) => setExpDesc(e.target.value)}
            placeholder="What did you build or do? (optional)"
            aria-label="Experience description"
            className="sm:col-span-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={addingSection === "experience"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Experience</span>
            </button>
          </div>
        </form>
      </section>

      {/* Projects */}
      <section
        id="section-projects"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <FolderGit2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Projects</h2>
        </div>

        {profile.projects.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No projects added yet.</p>
        ) : (
          <ul className="space-y-2">
            {profile.projects.map((proj) => (
              <li
                key={proj.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
              >
                <div>
                  <div className="font-medium">{proj.title}</div>
                  {proj.tech_stack.length > 0 ? (
                    <div className="text-xs text-[var(--accent)] mt-0.5">
                      {proj.tech_stack.join(", ")}
                    </div>
                  ) : null}
                  {proj.summary ? (
                    <p className="text-xs text-[var(--text-muted)] mt-1">{proj.summary}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={`Remove project ${proj.title}`}
                  onClick={() => void deleteItem("project", proj.id)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addItem(
              "project",
              {
                title: projTitle,
                tech_stack: projTech
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                summary: projSummary,
              },
              () => {
                setProjTitle("");
                setProjTech("");
                setProjSummary("");
              }
            );
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border)]"
        >
          <input
            type="text"
            required
            value={projTitle}
            onChange={(e) => setProjTitle(e.target.value)}
            placeholder="Project title"
            aria-label="Project title"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={projTech}
            onChange={(e) => setProjTech(e.target.value)}
            placeholder="Tech / tools used (comma-separated)"
            aria-label="Project tech stack"
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={projSummary}
            onChange={(e) => setProjSummary(e.target.value)}
            placeholder="What problem does it solve?"
            aria-label="Project summary"
            className="sm:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={addingSection === "project"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Project</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
