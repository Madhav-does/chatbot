import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { JobInputSchema, type FullCandidateProfile, type JobRecord } from "@/lib/types/domain";

export type JobFilter = {
  kind?: "job" | "internship" | "apprenticeship" | "assignment";
  search?: string;
};

export interface JobSourceProvider {
  readonly name: string;
  listJobs(supabase: SupabaseClient, filter?: JobFilter): Promise<JobRecord[]>;
  addManualJob(
    supabase: SupabaseClient,
    userId: string,
    input: unknown
  ): Promise<JobRecord>;
  importCsv(
    supabase: SupabaseClient,
    userId: string,
    csvText: string
  ): Promise<JobRecord[]>;
}

/**
 * Parses simple CSV with header:
 * kind,title,company,location,is_remote,min_qualification,required_skills,preferred_skills,stipend_or_ctc,description,apply_url
 * Skills can be pipe-separated (e.g. "Python|SQL|Git") or semicolon-separated.
 */
export function parseJobsCsv(csvText: string): Array<ReturnType<typeof JobInputSchema.parse>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one job row.");
  }

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const rows: Array<ReturnType<typeof JobInputSchema.parse>> = [];

  for (let i = 1; i < Math.min(lines.length, 51); i++) {
    const cols = splitCsvLine(lines[i]);
    const get = (name: string) => {
      const idx = headers.indexOf(name);
      return idx >= 0 ? (cols[idx] ?? "") : "";
    };

    const parseSkills = (raw: string) =>
      raw
        .split(/[|;]/)
        .map((s) => s.trim())
        .filter(Boolean);

    const rawKind = get("kind").toLowerCase();
    const kind =
      rawKind === "internship" || rawKind === "apprenticeship" || rawKind === "assignment"
        ? rawKind
        : "job";

    const validated = JobInputSchema.parse({
      kind,
      title: get("title"),
      company: get("company"),
      location: get("location") || "Tamil Nadu",
      is_remote: get("is_remote").toLowerCase() === "true",
      fresher_friendly: true,
      min_qualification: get("min_qualification"),
      required_skills: parseSkills(get("required_skills")),
      preferred_skills: parseSkills(get("preferred_skills")),
      stipend_or_ctc: get("stipend_or_ctc"),
      description: get("description"),
      apply_url: get("apply_url"),
    });
    rows.push(validated);
  }

  return rows;
}

export function scoreJobAgainstProfile(
  job: JobRecord,
  profile: FullCandidateProfile
): {
  matchedSkills: string[];
  missingSkills: string[];
  matchPercent: number;
} {
  const candidateSkills = profile.skills.map((s) => s.name.toLowerCase());
  const required = job.required_skills ?? [];

  if (required.length === 0) {
    return { matchedSkills: [], missingSkills: [], matchPercent: 50 };
  }

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of required) {
    const lower = req.toLowerCase();
    const hit = candidateSkills.some(
      (cs) => cs === lower || cs.includes(lower) || lower.includes(cs)
    );
    if (hit) matchedSkills.push(req);
    else missingSkills.push(req);
  }

  const matchPercent = Math.round((matchedSkills.length / required.length) * 100);
  return { matchedSkills, missingSkills, matchPercent };
}

class SupabasePluggableJobSource implements JobSourceProvider {
  readonly name = "supabase_curated_manual_csv";

  async listJobs(supabase: SupabaseClient, filter?: JobFilter): Promise<JobRecord[]> {
    let query = supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60);

    if (filter?.kind) {
      query = query.eq("kind", filter.kind);
    }

    const { data, error } = await query;
    if (error) throw new Error("Could not load jobs feed.");

    const jobs = (data ?? []) as JobRecord[];
    if (!filter?.search?.trim()) return jobs;

    const q = filter.search.trim().toLowerCase();
    return jobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.required_skills.some((s) => s.toLowerCase().includes(q))
    );
  }

  async addManualJob(
    supabase: SupabaseClient,
    userId: string,
    input: unknown
  ): Promise<JobRecord> {
    const parsed = JobInputSchema.parse(input);
    const { data, error } = await supabase
      .from("jobs")
      .insert({
        ...parsed,
        user_id: userId,
        source: "manual",
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error("Could not save job entry.");
    }
    return data as JobRecord;
  }

  async importCsv(
    supabase: SupabaseClient,
    userId: string,
    csvText: string
  ): Promise<JobRecord[]> {
    const parsedRows = parseJobsCsv(csvText);
    const toInsert = parsedRows.map((row) => ({
      ...row,
      user_id: userId,
      source: "csv" as const,
    }));

    const { data, error } = await supabase.from("jobs").insert(toInsert).select("*");
    if (error || !data) {
      throw new Error("Could not import jobs from CSV.");
    }
    return data as JobRecord[];
  }
}

// Single pluggable adapter instance; swap or compose with official API / partner feeds later.
export const jobSource: JobSourceProvider = new SupabasePluggableJobSource();
