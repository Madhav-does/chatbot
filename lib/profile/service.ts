import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import {
  ProposedProfileChangesSchema,
  type FullCandidateProfile,
} from "@/lib/types/domain";

function clampText(val: unknown, maxLen: number): string {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

function clampStringList(val: unknown, maxItemLen: number, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item !== "string") continue;
    const clean = item.trim().slice(0, maxItemLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseYearFields(
  startYearRaw: unknown,
  endYearRaw: unknown,
  isCurrentRaw: unknown
): { start_year: string; end_year: string; is_current: boolean } {
  const s = typeof startYearRaw === "string" ? startYearRaw.trim() : "";
  const e = typeof endYearRaw === "string" ? endYearRaw.trim() : "";
  const combined = `${s} ${e}`.trim();
  const isCurrent = Boolean(isCurrentRaw) || /present|current|pursuing|ongoing|expected/i.test(combined);
  const years = combined.match(/\b(19|20)\d{2}\b/g) ?? [];

  let start_year = s.length <= 60 ? s : years[0] ?? s.slice(0, 60);
  let end_year = e.length <= 60 ? e : "";

  if (!end_year) {
    if (isCurrent) {
      end_year = "Present";
    } else if (years.length >= 2) {
      end_year = years[years.length - 1] ?? "";
      if (!start_year) start_year = years[0] ?? "";
    } else if (years.length === 1) {
      end_year = years[0] ?? "";
    } else {
      end_year = e.slice(0, 60);
    }
  }

  return {
    start_year: start_year.slice(0, 60),
    end_year: end_year.slice(0, 60),
    is_current: isCurrent,
  };
}

/**
 * Normalizes AI-extracted or user-staged profile changes so real-world resumes of any
 * length or format (long date spans, 40+ skills, long bullets) pass approval cleanly.
 */
export function sanitizeProposedProfileChanges(
  rawChanges: unknown
): z.infer<typeof ProposedProfileChangesSchema> {
  const input = (rawChanges && typeof rawChanges === "object"
    ? rawChanges
    : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  if (input.profile && typeof input.profile === "object") {
    const p = input.profile as Record<string, unknown>;
    const cleanProfile: Record<string, unknown> = {};
    if (typeof p.full_name === "string" && p.full_name.trim())
      cleanProfile.full_name = p.full_name.trim().slice(0, 180);
    if (typeof p.email === "string" && p.email.trim())
      cleanProfile.email = p.email.trim().slice(0, 200);
    if (typeof p.phone === "string" && p.phone.trim())
      cleanProfile.phone = p.phone.trim().slice(0, 60);
    if (typeof p.city === "string" && p.city.trim())
      cleanProfile.city = p.city.trim().slice(0, 120);
    if (typeof p.state === "string" && p.state.trim())
      cleanProfile.state = p.state.trim().slice(0, 120);
    if (typeof p.headline === "string" && p.headline.trim())
      cleanProfile.headline = p.headline.trim().slice(0, 300);
    if (typeof p.summary === "string" && p.summary.trim())
      cleanProfile.summary = p.summary.trim().slice(0, MAX_TEXT_INPUT_CHARS);
    if (typeof p.career_goals === "string" && p.career_goals.trim())
      cleanProfile.career_goals = p.career_goals.trim().slice(0, MAX_TEXT_INPUT_CHARS);
    if (Array.isArray(p.target_roles))
      cleanProfile.target_roles = clampStringList(p.target_roles, 120, 25);
    if (Array.isArray(p.preferred_locations))
      cleanProfile.preferred_locations = clampStringList(p.preferred_locations, 120, 25);
    if (Array.isArray(p.qualifications))
      cleanProfile.qualifications = clampStringList(p.qualifications, 240, 30);
    if (Array.isArray(p.languages_known)) {
      const validProfs = new Set(["Basic", "Conversational", "Fluent", "Native"]);
      const langs = p.languages_known
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
        .map((l) => ({
          language: clampText(l.language, 60),
          proficiency: validProfs.has(String(l.proficiency))
            ? String(l.proficiency)
            : "Conversational",
        }))
        .filter((l) => l.language.length > 0)
        .slice(0, 20);
      if (langs.length > 0) cleanProfile.languages_known = langs;
    }
    if (Object.keys(cleanProfile).length > 0) out.profile = cleanProfile;
  }

  if (Array.isArray(input.add_education)) {
    const edus = input.add_education
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
      .map((e) => {
        const degree = clampText(e.degree, 200);
        const institution = clampText(e.institution, 240);
        if (!degree && !institution) return null;
        const years = parseYearFields(e.start_year, e.end_year, e.is_current);
        return {
          degree: degree || "Education",
          field_of_study: clampText(e.field_of_study, 200),
          institution: institution || "Not specified",
          location: clampText(e.location, 160),
          ...years,
          grade_or_cgpa: clampText(e.grade_or_cgpa, 120),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 15);
    if (edus.length > 0) out.add_education = edus;
  }

  if (Array.isArray(input.add_skills)) {
    const validCats = new Set(["technical", "tool", "soft", "domain", "language"]);
    const validProfs = new Set(["beginner", "intermediate", "advanced"]);
    const validSources = new Set(["user", "resume", "assessment"]);
    const seen = new Set<string>();
    const skills: Array<Record<string, unknown>> = [];

    for (const rawSkill of input.add_skills) {
      if (!rawSkill || typeof rawSkill !== "object") continue;
      const s = rawSkill as Record<string, unknown>;
      const rawName = typeof s.name === "string" ? s.name.trim() : "";
      if (!rawName) continue;
      const parts = rawName.length > 100 ? rawName.split(/[,;|]/).map((x) => x.trim()) : [rawName];
      for (const part of parts) {
        const name = part.slice(0, 100);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        const cat = String(s.category ?? "").toLowerCase();
        const prof = String(s.proficiency ?? "").toLowerCase();
        const src = String(s.source ?? "").toLowerCase();
        skills.push({
          name,
          category: validCats.has(cat) ? cat : "technical",
          proficiency: validProfs.has(prof) ? prof : "intermediate",
          source: validSources.has(src) ? src : "resume",
        });
        if (skills.length >= 60) break;
      }
      if (skills.length >= 60) break;
    }
    if (skills.length > 0) out.add_skills = skills;
  }

  if (Array.isArray(input.add_experiences)) {
    const validKinds = new Set(["internship", "work", "apprenticeship", "volunteer"]);
    const exps = input.add_experiences
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
      .map((e) => {
        const title = clampText(e.title, 200);
        const organization = clampText(e.organization, 240);
        if (!title && !organization) return null;
        const rawKind = String(e.kind ?? "").toLowerCase().trim();
        const kind = validKinds.has(rawKind)
          ? rawKind
          : /intern/i.test(rawKind)
          ? "internship"
          : /apprentice/i.test(rawKind)
          ? "apprenticeship"
          : /volunteer/i.test(rawKind)
          ? "volunteer"
          : "work";
        return {
          kind,
          title: title || "Role",
          organization: organization || "Not specified",
          location: clampText(e.location, 160),
          start_date: clampText(e.start_date, 60),
          end_date: clampText(e.end_date, 60),
          is_current: Boolean(e.is_current),
          description: clampText(e.description, MAX_TEXT_INPUT_CHARS),
          highlights: clampStringList(e.highlights, 1000, 30),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 15);
    if (exps.length > 0) out.add_experiences = exps;
  }

  if (Array.isArray(input.add_projects)) {
    const projs = input.add_projects
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
      .map((p) => {
        const title = clampText(p.title, 200);
        if (!title) return null;
        return {
          title,
          role: clampText(p.role, 160),
          tech_stack: clampStringList(p.tech_stack, 100, 30),
          summary: clampText(p.summary, MAX_TEXT_INPUT_CHARS),
          highlights: clampStringList(p.highlights, 1000, 30),
          project_url: clampText(p.project_url, 400),
          start_date: clampText(p.start_date, 60),
          end_date: clampText(p.end_date, 60),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 15);
    if (projs.length > 0) out.add_projects = projs;
  }

  return ProposedProfileChangesSchema.parse(out);
}

export async function getFullCandidateProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<FullCandidateProfile> {
  const [coreRes, eduRes, skillRes, expRes, projRes] = await Promise.all([
    supabase.from("candidate_profiles").select("*").eq("user_id", userId).single(),
    supabase
      .from("candidate_education")
      .select("*")
      .eq("user_id", userId)
      .order("end_year", { ascending: false }),
    supabase
      .from("candidate_skills")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("candidate_experiences")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("candidate_projects")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  if (coreRes.error || !coreRes.data) {
    throw new Error("Could not load your Candidate Profile.");
  }

  return {
    core: coreRes.data,
    education: eduRes.data ?? [],
    skills: skillRes.data ?? [],
    experiences: expRes.data ?? [],
    projects: projRes.data ?? [],
  };
}

export function formatProfileForPrompt(profile: FullCandidateProfile): string {
  const { core, education, skills, experiences, projects } = profile;
  const lines: string[] = [];

  lines.push(`Name: ${core.full_name || "[not provided]"}`);
  lines.push(`Location: ${[core.city, core.state].filter(Boolean).join(", ") || "[not provided]"}`);
  lines.push(`Headline: ${core.headline || "[not provided]"}`);
  lines.push(`Summary: ${core.summary || "[not provided]"}`);
  lines.push(`Career goals: ${core.career_goals || "[not provided]"}`);
  lines.push(
    `Target roles: ${core.target_roles.length > 0 ? core.target_roles.join(", ") : "[not provided]"}`
  );
  lines.push(
    `Preferred locations: ${
      core.preferred_locations.length > 0 ? core.preferred_locations.join(", ") : "[not provided]"
    }`
  );
  lines.push(
    `Languages known: ${
      Array.isArray(core.languages_known) && core.languages_known.length > 0
        ? core.languages_known.map((l) => `${l.language} (${l.proficiency})`).join(", ")
        : "[not provided]"
    }`
  );
  lines.push(
    `Qualifications: ${
      core.qualifications.length > 0 ? core.qualifications.join(", ") : "[not provided]"
    }`
  );

  if (education.length > 0) {
    lines.push("Education:");
    for (const edu of education) {
      lines.push(
        `- ${edu.degree}${edu.field_of_study ? ` in ${edu.field_of_study}` : ""} at ${edu.institution} (${edu.start_year || "?"}-${edu.is_current ? "Present" : edu.end_year || "?"})${edu.grade_or_cgpa ? `, Grade: ${edu.grade_or_cgpa}` : ""}`
      );
    }
  } else {
    lines.push("Education: [none added yet]");
  }

  if (skills.length > 0) {
    lines.push(
      `Skills: ${skills.map((s) => `${s.name} (${s.proficiency})`).join(", ")}`
    );
  } else {
    lines.push("Skills: [none added yet]");
  }

  if (experiences.length > 0) {
    lines.push("Internships / Experience:");
    for (const exp of experiences) {
      lines.push(
        `- [${exp.kind}] ${exp.title} at ${exp.organization} (${exp.start_date || "?"}-${exp.is_current ? "Present" : exp.end_date || "?"})`
      );
    }
  } else {
    lines.push("Internships / Experience: [none added yet]");
  }

  if (projects.length > 0) {
    lines.push("Projects:");
    for (const proj of projects) {
      lines.push(
        `- ${proj.title}${proj.tech_stack.length > 0 ? ` [${proj.tech_stack.join(", ")}]` : ""}: ${proj.summary || "[no summary]"}`
      );
    }
  } else {
    lines.push("Projects: [none added yet]");
  }

  return lines.join("\n");
}

export async function applyApprovedProfileChanges(
  supabase: SupabaseClient,
  userId: string,
  rawChanges: unknown
): Promise<void> {
  const changes: z.infer<typeof ProposedProfileChangesSchema> =
    sanitizeProposedProfileChanges(rawChanges);

  if (changes.profile && Object.keys(changes.profile).length > 0) {
    const cleanPatch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(changes.profile)) {
      if (v !== undefined) {
        cleanPatch[k] = v;
      }
    }
    if (Object.keys(cleanPatch).length > 0) {
      const { error } = await supabase
        .from("candidate_profiles")
        .update(cleanPatch)
        .eq("user_id", userId);
      if (error) throw new Error(`Failed to update profile core: ${error.message}`);
    }
  }

  if (changes.add_education && changes.add_education.length > 0) {
    const rows = changes.add_education.map((edu) => ({ ...edu, user_id: userId }));
    const { error } = await supabase.from("candidate_education").insert(rows);
    if (error) throw new Error(`Failed to add education: ${error.message}`);
  }

  if (changes.add_skills && changes.add_skills.length > 0) {
    const rows = changes.add_skills.map((skill) => ({ ...skill, user_id: userId }));
    const { error } = await supabase
      .from("candidate_skills")
      .upsert(rows, { onConflict: "user_id,name" });
    if (error) throw new Error(`Failed to add skills: ${error.message}`);
  }

  if (changes.add_experiences && changes.add_experiences.length > 0) {
    const rows = changes.add_experiences.map((exp) => ({ ...exp, user_id: userId }));
    const { error } = await supabase.from("candidate_experiences").insert(rows);
    if (error) throw new Error(`Failed to add experiences: ${error.message}`);
  }

  if (changes.add_projects && changes.add_projects.length > 0) {
    const rows = changes.add_projects.map((proj) => ({ ...proj, user_id: userId }));
    const { error } = await supabase.from("candidate_projects").insert(rows);
    if (error) throw new Error(`Failed to add projects: ${error.message}`);
  }
}
