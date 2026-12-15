import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getFullCandidateProfile } from "@/lib/profile/service";
import { jobSource, scoreJobAgainstProfile } from "@/lib/jobs/source";
import { enforceRateLimit, RateLimitError } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";
import { JobInputSchema } from "@/lib/types/domain";

const JobsQuerySchema = z.object({
  kind: z.enum(["job", "internship", "apprenticeship", "assignment"]).optional(),
  search: z.string().trim().max(100).optional(),
});

const PostJobBodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("manual"),
    job: JobInputSchema,
  }),
  z.object({
    mode: z.literal("csv"),
    csv: z.string().trim().min(10).max(MAX_TEXT_INPUT_CHARS),
  }),
]);

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const url = new URL(request.url);
    const parsedQuery = JobsQuerySchema.safeParse({
      kind: url.searchParams.get("kind") || undefined,
      search: url.searchParams.get("search") || undefined,
    });
    if (!parsedQuery.success) {
      return NextResponse.json({ error: "Invalid job filter parameters." }, { status: 400 });
    }
    const { kind, search } = parsedQuery.data;

    const [jobs, profile, appsRes] = await Promise.all([
      jobSource.listJobs(supabase, { kind, search }),
      getFullCandidateProfile(supabase, user.id),
      supabase
        .from("job_applications")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false }),
    ]);

    const ranked = jobs
      .map((job) => ({
        ...job,
        match: scoreJobAgainstProfile(job, profile),
      }))
      .sort((a, b) => b.match.matchPercent - a.match.matchPercent);

    return NextResponse.json({
      source: jobSource.name,
      jobs: ranked,
      applications: appsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load jobs." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    await enforceRateLimit(user.id, extractClientIp(request.headers));

    const body = await request.json().catch(() => null);
    const parsed = PostJobBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid job payload." },
        { status: 400 }
      );
    }

    if (parsed.data.mode === "manual") {
      const created = await jobSource.addManualJob(supabase, user.id, parsed.data.job);
      return NextResponse.json({ imported: [created] });
    }

    const imported = await jobSource.importCsv(supabase, user.id, parsed.data.csv);
    return NextResponse.json({ imported });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: err.message },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add job." },
      { status: 400 }
    );
  }
}
