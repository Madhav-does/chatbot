import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import {
  ProposedProfileChangesSchema,
  type FullCandidateProfile,
} from "@/lib/types/domain";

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
    ProposedProfileChangesSchema.parse(rawChanges);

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
