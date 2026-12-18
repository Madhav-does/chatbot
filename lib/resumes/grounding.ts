import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  FullCandidateProfile,
  ProfileProposal,
  ResumeContent,
} from "@/lib/types/domain";

type ProposedProfileChanges = ProfileProposal["proposed_changes"];

const PLACEHOLDER_EXACT = new Set([
  "n/a",
  "na",
  "none",
  "null",
  "undefined",
  "unknown",
  "not provided",
  "not specified",
  "not mentioned",
  "not available",
  "your name",
  "full name",
  "name here",
  "john doe",
  "jane doe",
  "sample name",
  "candidate name",
  "city, state",
  "your city",
  "lorem ipsum",
]);

const PLACEHOLDER_SUBSTRINGS = [
  "example.com",
  "example.org",
  "email@example",
  "your.email@",
  "youremail@",
  "1234567890",
  "0987654321",
  "9876543210",
  "0000000000",
  "123-456-7890",
  "555-555-",
  "john.doe",
  "jane.doe",
];

export function isPlaceholderText(value: string | undefined | null): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_EXACT.has(lower)) return true;
  return PLACEHOLDER_SUBSTRINGS.some((sub) => lower.includes(sub));
}

function cleanText(value: string | undefined | null): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed || isPlaceholderText(trimmed)) return "";
  return trimmed;
}

function meaningfulTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+.#/\s-]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
}

function tokenAppearsInSource(
  candidate: string,
  sourceLower: string,
  sourceAlphaNum: string
): boolean {
  const cleaned = candidate.trim().toLowerCase();
  if (!cleaned) return false;
  if (sourceLower.includes(cleaned)) return true;

  const compact = cleaned.replace(/[^a-z0-9]/g, "");
  if (compact.length >= 3 && sourceAlphaNum.includes(compact)) {
    return true;
  }

  // Handle short uppercase languages like C, R, Go cleanly on word boundaries
  if (cleaned.length <= 2) {
    const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    return rx.test(sourceLower);
  }

  const tokens = meaningfulTokens(cleaned);
  return tokens.some((tok) => sourceLower.includes(tok));
}

export interface ResumeGroundingResult {
  grounded: ResumeContent;
  strippedFields: string[];
  missingSections: string[];
  warnings: string[];
}

/**
 * Enforces anti-hallucination guarantees on extracted resume JSON:
 * 1) Always strips synthetic placeholder values ("John Doe", "example.com", "1234567890", etc.).
 * 2) When raw sourceText is available (TXT / DOCX), removes invented emails, phones, grades,
 *    skills, education, experiences, projects, or certifications not grounded in the document text.
 */
export function groundExtractedResumeAgainstSource(
  content: ResumeContent,
  sourceText?: string
): ResumeGroundingResult {
  const strippedFields: string[] = [];
  const warnings: string[] = [];
  const rawSource = (sourceText ?? "").trim();
  const hasSource = rawSource.length > 0;
  const sourceLower = rawSource.toLowerCase();
  const sourceAlphaNum = sourceLower.replace(/[^a-z0-9]/g, "");
  const sourceDigits = rawSource.replace(/\D/g, "");

  let full_name = cleanText(content.full_name);
  if (hasSource && full_name && !tokenAppearsInSource(full_name, sourceLower, sourceAlphaNum)) {
    full_name = "";
    strippedFields.push("full_name");
  }

  let email = cleanText(content.email);
  if (hasSource && email && !sourceLower.includes(email.toLowerCase())) {
    email = "";
    strippedFields.push("email");
  }

  let phone = cleanText(content.phone);
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length > 0 && /^(\d)\1{6,}$/.test(digits)) {
      phone = "";
      strippedFields.push("phone");
    } else if (hasSource && digits.length >= 7) {
      const tail = digits.slice(-7);
      if (!sourceDigits.includes(tail)) {
        phone = "";
        strippedFields.push("phone");
      }
    }
  }

  let location = cleanText(content.location);
  if (hasSource && location && !tokenAppearsInSource(location, sourceLower, sourceAlphaNum)) {
    location = "";
    strippedFields.push("location");
  }

  const headline = cleanText(content.headline);
  const summary = cleanText(content.summary);

  const skills = (content.skills ?? [])
    .map((s) => cleanText(s))
    .filter(Boolean)
    .filter((skill) => {
      if (!hasSource) return true;
      return tokenAppearsInSource(skill, sourceLower, sourceAlphaNum);
    });
  if (hasSource && skills.length < (content.skills ?? []).filter((s) => cleanText(s)).length) {
    strippedFields.push("ungrounded_skills");
  }

  const education = (content.education ?? [])
    .filter((e) => cleanText(e.degree) || cleanText(e.institution))
    .filter((e) => {
      if (!hasSource) return true;
      return (
        tokenAppearsInSource(e.institution, sourceLower, sourceAlphaNum) ||
        tokenAppearsInSource(e.degree, sourceLower, sourceAlphaNum)
      );
    })
    .map((e) => {
      let grade = cleanText(e.grade);
      if (hasSource && grade) {
        const gradeDigits = grade.replace(/\D/g, "");
        const gradeAppears =
          sourceLower.includes(grade.toLowerCase()) ||
          (gradeDigits.length >= 2 && sourceDigits.includes(gradeDigits));
        if (!gradeAppears) {
          grade = "";
          strippedFields.push("education_grade");
        }
      }
      return {
        degree: cleanText(e.degree),
        field_of_study: cleanText(e.field_of_study),
        institution: cleanText(e.institution),
        year: cleanText(e.year),
        grade,
      };
    });

  const experiences = (content.experiences ?? [])
    .filter((exp) => cleanText(exp.title) || cleanText(exp.organization))
    .filter((exp) => {
      if (!hasSource) return true;
      return (
        tokenAppearsInSource(exp.organization, sourceLower, sourceAlphaNum) ||
        tokenAppearsInSource(exp.title, sourceLower, sourceAlphaNum)
      );
    })
    .map((exp) => ({
      kind: cleanText(exp.kind).toLowerCase() || "internship",
      title: cleanText(exp.title),
      organization: cleanText(exp.organization),
      duration: cleanText(exp.duration),
      bullets: (exp.bullets ?? []).map((b) => cleanText(b)).filter(Boolean),
    }));

  const projects = (content.projects ?? [])
    .filter((p) => cleanText(p.title))
    .filter((p) => {
      if (!hasSource) return true;
      return tokenAppearsInSource(p.title, sourceLower, sourceAlphaNum);
    })
    .map((p) => ({
      title: cleanText(p.title),
      tech_stack: (p.tech_stack ?? []).map((t) => cleanText(t)).filter(Boolean),
      bullets: (p.bullets ?? []).map((b) => cleanText(b)).filter(Boolean),
    }));

  const certifications = (content.certifications ?? [])
    .map((c) => cleanText(c))
    .filter(Boolean)
    .filter((c) => {
      if (!hasSource) return true;
      return tokenAppearsInSource(c, sourceLower, sourceAlphaNum);
    });

  const languages = (content.languages ?? [])
    .map((l) => cleanText(l))
    .filter(Boolean)
    .filter((l) => {
      if (!hasSource) return true;
      return tokenAppearsInSource(l, sourceLower, sourceAlphaNum);
    });

  const missingSections: string[] = [];
  if (!full_name) missingSections.push("full_name");
  if (!email && !phone) missingSections.push("contact");
  if (education.length === 0) missingSections.push("education");
  if (skills.length === 0) missingSections.push("skills");

  if (strippedFields.length > 0) {
    warnings.push(
      "Some unverified fields were removed so nothing outside your uploaded document is added automatically."
    );
  }
  if (missingSections.length > 0) {
    warnings.push(
      `Not found in document: ${missingSections.join(", ")}. You can fill missing details when reviewing or in your Profile.`
    );
  }

  return {
    grounded: {
      full_name,
      email,
      phone,
      location,
      headline,
      summary,
      skills,
      education,
      experiences,
      projects,
      certifications,
      languages,
    },
    strippedFields,
    missingSections,
    warnings,
  };
}

export interface ProfileDiffSummary {
  alreadyInProfile: {
    full_name: string | null;
    headline: string | null;
    location: string | null;
    skills: string[];
    education_count: number;
    experience_count: number;
    project_count: number;
  };
  newFromDocument: {
    skills: string[];
    education_count: number;
    experience_count: number;
    project_count: number;
  };
}

export function computeProfileComparison(
  proposal: ProposedProfileChanges,
  existing: FullCandidateProfile | null
): ProfileDiffSummary {
  const existingSkillsSet = new Set(
    (existing?.skills ?? []).map((s) => s.name.trim().toLowerCase())
  );
  const proposedSkillNames = (proposal.add_skills ?? [])
    .map((s) => (typeof s === "string" ? s : s.name).trim())
    .filter(Boolean);
  const newSkills = proposedSkillNames.filter(
    (s) => !existingSkillsSet.has(s.toLowerCase())
  );

  const locationStr = [existing?.core?.city, existing?.core?.state]
    .filter(Boolean)
    .join(", ");

  return {
    alreadyInProfile: {
      full_name: existing?.core?.full_name || null,
      headline: existing?.core?.headline || null,
      location: locationStr || null,
      skills: (existing?.skills ?? []).map((s) => s.name),
      education_count: existing?.education.length ?? 0,
      experience_count: existing?.experiences.length ?? 0,
      project_count: existing?.projects.length ?? 0,
    },
    newFromDocument: {
      skills: newSkills,
      education_count: proposal.add_education?.length ?? 0,
      experience_count: proposal.add_experiences?.length ?? 0,
      project_count: proposal.add_projects?.length ?? 0,
    },
  };
}

export function pickUniqueTitle(baseTitle: string, existingTitles: string[]): string {
  const normalizedExisting = new Set(
    existingTitles.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );
  const cleanBase = baseTitle.trim().slice(0, 90) || "Untitled Resume";
  if (!normalizedExisting.has(cleanBase.toLowerCase())) {
    return cleanBase;
  }
  let counter = 2;
  while (counter <= 99) {
    const candidate = `${cleanBase.slice(0, 84)} (v${counter})`;
    if (!normalizedExisting.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }
  return `${cleanBase.slice(0, 78)} (${Date.now().toString().slice(-4)})`;
}

export async function allocateUniqueResumeTitle(
  supabase: SupabaseClient,
  userId: string,
  requestedTitle: string
): Promise<{ uniqueTitle: string; hasMaster: boolean }> {
  const { data } = await supabase
    .from("resumes")
    .select("title, is_master")
    .eq("user_id", userId);

  const rows = (data ?? []) as Array<{ title: string | null; is_master: boolean | null }>;
  const existingTitles = rows.map((r) => r.title ?? "").filter(Boolean);
  const hasMaster = rows.some((r) => Boolean(r.is_master));

  return {
    uniqueTitle: pickUniqueTitle(requestedTitle, existingTitles),
    hasMaster,
  };
}
