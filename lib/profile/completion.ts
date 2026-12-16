import type { FullCandidateProfile } from "@/lib/types/domain";

export type ProfileCompletionSection = {
  key: "basic" | "education" | "skills" | "projects" | "resume";
  label: string;
  completed: boolean;
  href: string;
};

export type ProfileCompletionResult = {
  percent: number;
  completedCount: number;
  totalCount: number;
  sections: ProfileCompletionSection[];
  missingSections: ProfileCompletionSection[];
};

/**
 * Calculates profile completion strictly from real saved profile and resume rows.
 * Optional encouragement only — never blocks chat or other features.
 */
export function calculateProfileCompletion(
  profile: FullCandidateProfile,
  resumeCount: number
): ProfileCompletionResult {
  const hasBasic =
    profile.core.full_name.trim().length > 0 &&
    (profile.core.career_goals.trim().length > 0 ||
      profile.core.headline.trim().length > 0);
  const hasEducation = profile.education.length > 0;
  const hasSkills = profile.skills.length > 0;
  const hasProjectsOrExperience =
    profile.projects.length > 0 || profile.experiences.length > 0;
  const hasResume = resumeCount > 0;

  const sections: ProfileCompletionSection[] = [
    {
      key: "basic",
      label: "Basic information",
      completed: hasBasic,
      href: "/profile#section-basic",
    },
    {
      key: "education",
      label: "Education",
      completed: hasEducation,
      href: "/profile#section-education",
    },
    {
      key: "skills",
      label: "Skills",
      completed: hasSkills,
      href: "/profile#section-skills",
    },
    {
      key: "projects",
      label: "Projects",
      completed: hasProjectsOrExperience,
      href: "/profile#section-projects",
    },
    {
      key: "resume",
      label: "Resume",
      completed: hasResume,
      href: "/resumes",
    },
  ];

  const completedCount = sections.filter((s) => s.completed).length;
  const totalCount = sections.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    percent,
    completedCount,
    totalCount,
    sections,
    missingSections: sections.filter((s) => !s.completed),
  };
}
