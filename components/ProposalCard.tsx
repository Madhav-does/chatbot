"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Trash2, UserCheck, X } from "lucide-react";
import type { ProfileProposal } from "@/lib/types/domain";

type ProposedProfileChanges = ProfileProposal["proposed_changes"];
type ProposedSkill = NonNullable<ProposedProfileChanges["add_skills"]>[number];

type ProposalCardProps = {
  proposal: ProfileProposal;
  onResolved?: (updated: ProfileProposal) => void;
};

type ExistingProfileSummary = {
  full_name: string;
  headline: string;
  location: string;
  skillsCount: number;
  educationCount: number;
  experienceCount: number;
  projectCount: number;
};

function cloneChanges(src: ProposedProfileChanges): ProposedProfileChanges {
  return {
    profile: src.profile ? { ...src.profile } : undefined,
    add_skills: src.add_skills ? src.add_skills.map((s) => ({ ...s })) : undefined,
    add_education: src.add_education
      ? src.add_education.map((e) => ({ ...e }))
      : undefined,
    add_experiences: src.add_experiences
      ? src.add_experiences.map((e) => ({
          ...e,
          highlights: e.highlights ? [...e.highlights] : [],
        }))
      : undefined,
    add_projects: src.add_projects
      ? src.add_projects.map((p) => ({
          ...p,
          tech_stack: p.tech_stack ? [...p.tech_stack] : [],
          highlights: p.highlights ? [...p.highlights] : [],
        }))
      : undefined,
  };
}

function skillsToCsv(skills: ProposedSkill[] | undefined): string {
  return (skills ?? []).map((s) => s.name).filter(Boolean).join(", ");
}

export function ProposalCard({ proposal, onResolved }: ProposalCardProps) {
  const [resolvedStatus, setResolvedStatus] = useState<
    ProfileProposal["status"] | null
  >(null);
  const status = resolvedStatus ?? proposal.status;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProposedProfileChanges>(() =>
    cloneChanges(proposal.proposed_changes)
  );
  const [skillsInput, setSkillsInput] = useState(() =>
    skillsToCsv(proposal.proposed_changes.add_skills)
  );
  const [existingSummary, setExistingSummary] =
    useState<ExistingProfileSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "pending") return;
    let cancelled = false;
    fetch("/api/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.profile?.core) return;
        const p = json.profile;
        setExistingSummary({
          full_name: p.core.full_name || "",
          headline: p.core.headline || "",
          location: [p.core.city, p.core.state].filter(Boolean).join(", "),
          skillsCount: Array.isArray(p.skills) ? p.skills.length : 0,
          educationCount: Array.isArray(p.education) ? p.education.length : 0,
          experienceCount: Array.isArray(p.experiences) ? p.experiences.length : 0,
          projectCount: Array.isArray(p.projects) ? p.projects.length : 0,
        });
      })
      .catch(() => {
        // Optional comparison context; ignore network failures silently
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  function buildEditedPayload(): ProposedProfileChanges {
    const existingByLower = new Map(
      (draft.add_skills ?? []).map((s) => [s.name.trim().toLowerCase(), s])
    );
    const parsedSkills: ProposedSkill[] = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => {
        const match = existingByLower.get(name.toLowerCase());
        return (
          match ?? {
            name,
            category: "technical",
            proficiency: "beginner",
            source: "resume",
          }
        );
      });

    return {
      ...draft,
      ...(skillsInput.trim() || (draft.add_skills && draft.add_skills.length > 0)
        ? { add_skills: parsedSkills }
        : {}),
    };
  }

  async function handleAction(action: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const payload: {
        action: "approve" | "reject";
        edited_changes?: ProposedProfileChanges;
      } = { action };

      if (action === "approve" && editing) {
        payload.edited_changes = buildEditedPayload();
      }

      const res = await fetch(`/api/profile/proposals/${proposal.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? "Could not save your decision. Please try again.");
        return;
      }
      setEditing(false);
      setResolvedStatus(json.proposal.status);
      onResolved?.(json.proposal);
    } catch {
      setError("Network error while saving approval.");
    } finally {
      setBusy(false);
    }
  }

  const activeDraft = editing ? draft : cloneChanges(proposal.proposed_changes);
  const changes = editing ? buildEditedPayload() : activeDraft;
  const profilePatch = changes.profile;
  const draftProfile = draft.profile ?? {};

  return (
    <div className="my-3 rounded-xl border border-emerald-500/30 bg-emerald-50/70 p-4 text-sm dark:border-emerald-500/30 dark:bg-emerald-950/25">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
          <UserCheck className="h-4 w-4 shrink-0" />
          <span>Review extracted &amp; proposed profile updates</span>
        </div>
        {status !== "pending" ? (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              status === "approved"
                ? "bg-emerald-600 text-white"
                : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {status === "approved" ? "Saved to profile" : "Dismissed"}
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!editing) {
                setDraft(cloneChanges(proposal.proposed_changes));
                setSkillsInput(skillsToCsv(proposal.proposed_changes.add_skills));
              }
              setEditing((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-emerald-100/60 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Pencil className="h-3 w-3" />
            {editing ? "Preview changes" : "Edit before saving"}
          </button>
        )}
      </div>

      {proposal.reason && (
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Source: {proposal.reason}
        </p>
      )}

      {status === "pending" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300">
          <span className="rounded bg-amber-100 px-2 py-0.5 font-medium dark:bg-amber-900/40">
            Needs your confirmation
          </span>
          <span>
            Nothing is written to your profile until you approve. Check blanks or edit any item first.
          </span>
        </div>
      )}

      {status === "pending" && existingSummary && (
        <div className="mt-2 rounded-lg border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Already in your profile:{" "}
          </span>
          {existingSummary.full_name ||
          existingSummary.skillsCount > 0 ||
          existingSummary.educationCount > 0 ? (
            <span>
              {existingSummary.full_name
                ? `Name (${existingSummary.full_name})`
                : "Name not set"}
              {existingSummary.headline ? ` · ${existingSummary.headline}` : ""}
              {` · ${existingSummary.skillsCount} skills · ${existingSummary.educationCount} education · ${existingSummary.experienceCount} experience · ${existingSummary.projectCount} projects`}
            </span>
          ) : (
            <span>
              Your profile is currently empty. Approving will save only the checked details below.
            </span>
          )}
        </div>
      )}

      {editing ? (
        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950/70">
          <div className="grid gap-2 sm:grid-cols-2">
            {draft.profile && (
              <>
                <label className="space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Full name
                  </span>
                  <input
                    value={draftProfile.full_name ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draftProfile, full_name: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    placeholder="Leave blank if missing"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Headline
                  </span>
                  <input
                    value={draftProfile.headline ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draftProfile, headline: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    City
                  </span>
                  <input
                    value={draftProfile.city ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draftProfile, city: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    State
                  </span>
                  <input
                    value={draftProfile.state ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draftProfile, state: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
              </>
            )}
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Skills to add (comma-separated)
            </span>
            <input
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              placeholder="e.g. Python, SQL, React"
            />
          </label>

          {draft.add_education && draft.add_education.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium text-slate-600 dark:text-slate-300">
                Education entries
              </p>
              {draft.add_education.map((edu, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-md border border-slate-200 p-2 sm:grid-cols-[1fr_1fr_90px_auto] dark:border-slate-800"
                >
                  <input
                    value={edu.degree}
                    onChange={(e) => {
                      const next = [...(draft.add_education ?? [])];
                      next[idx] = { ...edu, degree: e.target.value };
                      setDraft({ ...draft, add_education: next });
                    }}
                    placeholder="Degree"
                    className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    value={edu.institution}
                    onChange={(e) => {
                      const next = [...(draft.add_education ?? [])];
                      next[idx] = { ...edu, institution: e.target.value };
                      setDraft({ ...draft, add_education: next });
                    }}
                    placeholder="Institution"
                    className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    value={edu.end_year ?? ""}
                    onChange={(e) => {
                      const next = [...(draft.add_education ?? [])];
                      next[idx] = { ...edu, end_year: e.target.value };
                      setDraft({ ...draft, add_education: next });
                    }}
                    placeholder="Year"
                    className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    aria-label="Remove education item"
                    onClick={() => {
                      const next = (draft.add_education ?? []).filter(
                        (_, i) => i !== idx
                      );
                      setDraft({ ...draft, add_education: next });
                    }}
                    className="inline-flex items-center justify-center rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {draft.add_experiences && draft.add_experiences.length > 0 && (
            <div className="space-y-1">
              <p className="font-medium text-slate-600 dark:text-slate-300">
                Experience entries
              </p>
              {draft.add_experiences.map((exp, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-200 p-2 dark:border-slate-800"
                >
                  <span className="truncate">
                    {exp.title} — {exp.organization}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove experience item"
                    onClick={() => {
                      const next = (draft.add_experiences ?? []).filter(
                        (_, i) => i !== idx
                      );
                      setDraft({ ...draft, add_experiences: next });
                    }}
                    className="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {draft.add_projects && draft.add_projects.length > 0 && (
            <div className="space-y-1">
              <p className="font-medium text-slate-600 dark:text-slate-300">
                Project entries
              </p>
              {draft.add_projects.map((proj, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-200 p-2 dark:border-slate-800"
                >
                  <span className="truncate">{proj.title}</span>
                  <button
                    type="button"
                    aria-label="Remove project item"
                    onClick={() => {
                      const next = (draft.add_projects ?? []).filter(
                        (_, i) => i !== idx
                      );
                      setDraft({ ...draft, add_projects: next });
                    }}
                    className="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-2.5 space-y-1 text-xs text-slate-700 dark:text-slate-200">
          {profilePatch?.full_name && (
            <li>
              <strong>Name:</strong> {profilePatch.full_name}
            </li>
          )}
          {profilePatch?.email && (
            <li>
              <strong>Email:</strong> {profilePatch.email}
            </li>
          )}
          {profilePatch?.phone && (
            <li>
              <strong>Phone:</strong> {profilePatch.phone}
            </li>
          )}
          {profilePatch?.headline && (
            <li>
              <strong>Headline:</strong> {profilePatch.headline}
            </li>
          )}
          {(profilePatch?.city || profilePatch?.state) && (
            <li>
              <strong>Location:</strong>{" "}
              {[profilePatch.city, profilePatch.state].filter(Boolean).join(", ")}
            </li>
          )}
          {profilePatch?.career_goals && (
            <li>
              <strong>Career goals:</strong> {profilePatch.career_goals}
            </li>
          )}
          {profilePatch?.target_roles && profilePatch.target_roles.length > 0 && (
            <li>
              <strong>Target roles:</strong> {profilePatch.target_roles.join(", ")}
            </li>
          )}
          {changes.add_skills && changes.add_skills.length > 0 && (
            <li>
              <strong>Extracted skills:</strong>{" "}
              {changes.add_skills.map((s) => s.name).join(", ")}
            </li>
          )}
          {changes.add_education && changes.add_education.length > 0 && (
            <li>
              <strong>Extracted education:</strong>{" "}
              {changes.add_education
                .map(
                  (e) =>
                    `${e.degree} at ${e.institution}${
                      e.end_year ? ` (${e.end_year})` : ""
                    }${e.grade_or_cgpa ? ` · ${e.grade_or_cgpa}` : ""}`
                )
                .join("; ")}
            </li>
          )}
          {changes.add_experiences && changes.add_experiences.length > 0 && (
            <li>
              <strong>Extracted experience:</strong>{" "}
              {changes.add_experiences
                .map((e) => `${e.title} at ${e.organization}`)
                .join("; ")}
            </li>
          )}
          {changes.add_projects && changes.add_projects.length > 0 && (
            <li>
              <strong>Extracted projects:</strong>{" "}
              {changes.add_projects.map((p) => p.title).join("; ")}
            </li>
          )}
        </ul>
      )}

      {error && (
        <p className="mt-2 rounded-md border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {status === "pending" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            {busy ? "Saving..." : editing ? "Save edited changes" : "Approve & Save"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("reject")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
