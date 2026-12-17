import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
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
      location: get("location") || "Remote / Flexible",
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

const KNOWN_SKILL_TERMS = [
  "Python",
  "SQL",
  "JavaScript",
  "TypeScript",
  "React",
  "Next.js",
  "Node.js",
  "Java",
  "C++",
  "Go",
  "PostgreSQL",
  "MySQL",
  "Excel",
  "Power BI",
  "Tableau",
  "Docker",
  "AWS",
  "Azure",
  "GCP",
  "Git",
  "HTML",
  "CSS",
  "Tailwind CSS",
  "REST API",
  "Figma",
  "UI/UX",
  "SEO",
  "Digital Marketing",
  "Content Writing",
  "Accounting",
  "Tally",
  "GST",
  "Sales",
  "Customer Support",
  "CRM",
  "QA",
  "Playwright",
  "Selenium",
  "Linux",
  "Cybersecurity",
  "Machine Learning",
  "Data Analysis",
];

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSkillsFromJobText(
  title: string,
  tags: string[],
  description: string
): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (s: string) => {
    const clean = s.trim().slice(0, 80);
    if (!clean || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    found.push(clean);
  };

  for (const tag of tags) {
    if (tag && tag.length <= 40) add(tag);
  }
  const haystack = `${title} ${description}`.toLowerCase();
  for (const skill of KNOWN_SKILL_TERMS) {
    if (haystack.includes(skill.toLowerCase())) add(skill);
    if (found.length >= 10) break;
  }
  return found.slice(0, 10);
}

function detectJobKind(title: string): "job" | "internship" | "apprenticeship" {
  const lower = title.toLowerCase();
  if (/\bintern\b|\binternship\b/.test(lower)) return "internship";
  if (/\bapprentice\b|\bapprenticeship\b/.test(lower)) return "apprenticeship";
  return "job";
}

type NormalizedFeedJob = {
  source: "partner_feed";
  kind: "job" | "internship" | "apprenticeship";
  title: string;
  company: string;
  location: string;
  is_remote: boolean;
  fresher_friendly: boolean;
  min_qualification: string;
  required_skills: string[];
  preferred_skills: string[];
  stipend_or_ctc: string;
  description: string;
  apply_url: string;
  external_id: string;
};

const liveSyncTimestamps = new Map<string, number>();
const LIVE_FEED_TTL_MS = 5 * 60 * 1000;

async function fetchLivePublicFeeds(search?: string): Promise<NormalizedFeedJob[]> {
  const q = (search ?? "").trim();
  const tasks: Array<Promise<NormalizedFeedJob[]>> = [];

  // 1. Remotive public remote jobs API (no API key required)
  tasks.push(
    (async () => {
      try {
        const url = `https://remotive.com/api/remote-jobs?limit=12${
          q ? `&search=${encodeURIComponent(q)}` : ""
        }`;
        const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
        if (!res.ok) return [];
        const json = (await res.json()) as {
          jobs?: Array<{
            id: number;
            url?: string;
            title?: string;
            company_name?: string;
            candidate_required_location?: string;
            salary?: string;
            tags?: string[];
            description?: string;
          }>;
        };
        return (json.jobs ?? [])
          .filter((j) => j.title && j.company_name)
          .slice(0, 10)
          .map((j) => {
            const title = String(j.title).trim().slice(0, 160);
            const desc = stripHtmlTags(String(j.description ?? "")).slice(0, 2000);
            const tags = Array.isArray(j.tags) ? j.tags : [];
            return {
              source: "partner_feed" as const,
              kind: detectJobKind(title),
              title,
              company: String(j.company_name).trim().slice(0, 160),
              location:
                String(j.candidate_required_location ?? "Remote").trim().slice(0, 140) ||
                "Remote",
              is_remote: true,
              fresher_friendly: /junior|entry|intern|trainee|associate|graduate|fresher/i.test(
                `${title} ${desc}`
              ),
              min_qualification: "",
              required_skills: extractSkillsFromJobText(title, tags, desc),
              preferred_skills: [],
              stipend_or_ctc: String(j.salary ?? "").trim().slice(0, 100),
              description: desc,
              apply_url: String(j.url ?? "").trim().slice(0, 300),
              external_id: `remotive-${j.id}`,
            };
          });
      } catch {
        return [];
      }
    })()
  );

  // 2. Arbeitnow public job board API (no API key required)
  tasks.push(
    (async () => {
      try {
        const res = await fetch("https://www.arbeitnow.com/api/job-board-api", {
          signal: AbortSignal.timeout(3500),
        });
        if (!res.ok) return [];
        const json = (await res.json()) as {
          data?: Array<{
            slug?: string;
            company_name?: string;
            title?: string;
            description?: string;
            remote?: boolean;
            url?: string;
            tags?: string[];
            location?: string;
          }>;
        };
        const lowerQ = q.toLowerCase();
        const filtered = (json.data ?? []).filter((j) => {
          if (!j.title || !j.company_name || !j.slug) return false;
          if (!lowerQ) return true;
          const hay = `${j.title} ${j.company_name} ${j.location ?? ""} ${(j.tags ?? []).join(" ")}`.toLowerCase();
          return hay.includes(lowerQ);
        });
        return filtered.slice(0, 10).map((j) => {
          const title = String(j.title).trim().slice(0, 160);
          const desc = stripHtmlTags(String(j.description ?? "")).slice(0, 2000);
          const tags = Array.isArray(j.tags) ? j.tags : [];
          return {
            source: "partner_feed" as const,
            kind: detectJobKind(title),
            title,
            company: String(j.company_name).trim().slice(0, 160),
            location: String(j.location ?? (j.remote ? "Remote" : "Global"))
              .trim()
              .slice(0, 140),
            is_remote: Boolean(j.remote),
            fresher_friendly: /junior|entry|intern|trainee|associate|graduate|working student/i.test(
              `${title} ${desc}`
            ),
            min_qualification: "",
            required_skills: extractSkillsFromJobText(title, tags, desc),
            preferred_skills: [],
            stipend_or_ctc: "",
            description: desc,
            apply_url: String(j.url ?? "").trim().slice(0, 300),
            external_id: `arbeitnow-${String(j.slug).slice(0, 120)}`,
          };
        });
      } catch {
        return [];
      }
    })()
  );

  // 3. Optional Adzuna India API when ADZUNA_APP_ID & ADZUNA_APP_KEY are configured
  const adzunaId = process.env.ADZUNA_APP_ID?.trim();
  const adzunaKey = process.env.ADZUNA_APP_KEY?.trim();
  if (adzunaId && adzunaKey) {
    tasks.push(
      (async () => {
        try {
          const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${encodeURIComponent(
            adzunaId
          )}&app_key=${encodeURIComponent(adzunaKey)}&results_per_page=10${
            q ? `&what=${encodeURIComponent(q)}` : ""
          }`;
          const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
          if (!res.ok) return [];
          const json = (await res.json()) as {
            results?: Array<{
              id: string;
              title?: string;
              company?: { display_name?: string };
              location?: { display_name?: string };
              description?: string;
              redirect_url?: string;
              salary_min?: number;
              salary_max?: number;
            }>;
          };
          return (json.results ?? [])
            .filter((j) => j.title && j.company?.display_name)
            .slice(0, 10)
            .map((j) => {
              const title = String(j.title).trim().slice(0, 160);
              const desc = stripHtmlTags(String(j.description ?? "")).slice(0, 2000);
              const salary =
                j.salary_min || j.salary_max
                  ? `₹${Math.round((j.salary_min ?? 0) / 1000)}k–₹${Math.round(
                      (j.salary_max ?? j.salary_min ?? 0) / 1000
                    )}k`
                  : "";
              return {
                source: "partner_feed" as const,
                kind: detectJobKind(title),
                title,
                company: String(j.company?.display_name ?? "Company").trim().slice(0, 160),
                location: String(j.location?.display_name ?? "India").trim().slice(0, 140),
                is_remote: /remote/i.test(`${title} ${desc}`),
                fresher_friendly: /junior|entry|intern|fresher|trainee|graduate/i.test(
                  `${title} ${desc}`
                ),
                min_qualification: "",
                required_skills: extractSkillsFromJobText(title, [], desc),
                preferred_skills: [],
                stipend_or_ctc: salary,
                description: desc,
                apply_url: String(j.redirect_url ?? "").trim().slice(0, 300),
                external_id: `adzuna-in-${j.id}`,
              };
            });
        } catch {
          return [];
        }
      })()
    );
  }

  const settled = await Promise.all(tasks);
  return settled.flat();
}

async function syncLiveJobsToDatabase(search?: string): Promise<void> {
  if (process.env.VITEST || process.env.NODE_ENV === "test") return;
  const cacheKey = (search ?? "").trim().toLowerCase() || "__default__";
  const lastSync = liveSyncTimestamps.get(cacheKey) ?? 0;
  if (Date.now() - lastSync < LIVE_FEED_TTL_MS) return;

  const admin = getAdminSupabaseClient();
  if (!admin) return;

  liveSyncTimestamps.set(cacheKey, Date.now());
  const feedJobs = await fetchLivePublicFeeds(search);
  if (feedJobs.length === 0) return;

  const extIds = feedJobs.map((j) => j.external_id);
  const { data: existing } = await admin
    .from("jobs")
    .select("external_id")
    .in("external_id", extIds);

  const existingSet = new Set((existing ?? []).map((r) => String(r.external_id)));
  const freshRows = feedJobs
    .filter((j) => !existingSet.has(j.external_id))
    .slice(0, 16)
    .map((j) => ({
      ...j,
      user_id: null,
    }));

  if (freshRows.length > 0) {
    await admin.from("jobs").insert(freshRows);
  }
}

class SupabasePluggableJobSource implements JobSourceProvider {
  readonly name = "supabase_and_live_public_feeds";

  async listJobs(supabase: SupabaseClient, filter?: JobFilter): Promise<JobRecord[]> {
    await syncLiveJobsToDatabase(filter?.search).catch(() => {});

    let query = supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(80);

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
        j.description.toLowerCase().includes(q) ||
        j.required_skills.some((s) => s.toLowerCase().includes(q)) ||
        j.preferred_skills.some((s) => s.toLowerCase().includes(q))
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
