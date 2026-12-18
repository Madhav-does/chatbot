import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { getFullCandidateProfile } from "@/lib/profile/service";
import { allocateUniqueResumeTitle } from "@/lib/resumes/grounding";
import { STORAGE_BUCKET } from "@/lib/constants";
import { ResumeContentSchema, type ResumeContent } from "@/lib/types/domain";

const CreateResumeSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  role_target: z.string().trim().max(120).default("General / Master"),
  is_master: z.boolean().default(false),
  from_profile: z.boolean().default(true),
  content: ResumeContentSchema.optional(),
});

function buildResumeContentFromProfile(
  profile: Awaited<ReturnType<typeof getFullCandidateProfile>>
): ResumeContent {
  const { core, education, skills, experiences, projects } = profile;
  return {
    full_name: core.full_name || "[Your Full Name]",
    email: core.email || "[Your Email]",
    phone: core.phone || "[Phone Number]",
    location: [core.city, core.state].filter(Boolean).join(", ") || "[City, State]",
    headline: core.headline || "[Target Role | Key Skills]",
    summary:
      core.summary ||
      "[Write 2 short sentences about your degree, key skills, and target fresher role.]",
    skills: skills.map((s) => s.name),
    education: education.map((e) => ({
      degree: e.degree,
      field_of_study: e.field_of_study,
      institution: e.institution,
      year: e.is_current ? "Present" : e.end_year,
      grade: e.grade_or_cgpa,
    })),
    experiences: experiences.map((exp) => ({
      kind: exp.kind,
      title: exp.title,
      organization: exp.organization,
      duration: [exp.start_date, exp.is_current ? "Present" : exp.end_date]
        .filter(Boolean)
        .join(" - "),
      bullets:
        exp.highlights.length > 0
          ? exp.highlights
          : exp.description
          ? [exp.description]
          : ["[Describe what you worked on and the outcome]"],
    })),
    projects: projects.map((proj) => ({
      title: proj.title,
      tech_stack: proj.tech_stack,
      bullets:
        proj.highlights.length > 0
          ? proj.highlights
          : proj.summary
          ? [proj.summary]
          : ["[Describe the problem solved and tools used]"],
    })),
    certifications: core.qualifications ?? [],
    languages: (core.languages_known ?? []).map((l) => l.language),
  };
}

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("resumes")
      .select("*")
      .eq("user_id", user.id)
      .order("is_master", { ascending: false })
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Could not load resumes." }, { status: 500 });
    }

    const withSignedUrls = await Promise.all(
      (data ?? []).map(async (r) => {
        if (!r.source_file_path) return { ...r, source_file_url: null };
        const { data: signed } = await supabase.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(r.source_file_path, 3600);
        return { ...r, source_file_url: signed?.signedUrl ?? null };
      })
    );

    return NextResponse.json({ resumes: withSignedUrls });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load resumes." },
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

    await ensureUserRecords(supabase, user);

    const body = await request.json().catch(() => null);
    const parsed = CreateResumeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid resume details." },
        { status: 400 }
      );
    }

    let content: ResumeContent;
    if (parsed.data.content) {
      content = parsed.data.content;
    } else if (parsed.data.from_profile) {
      const profile = await getFullCandidateProfile(supabase, user.id);
      content = buildResumeContentFromProfile(profile);
    } else {
      content = ResumeContentSchema.parse({});
    }

    const { uniqueTitle, hasMaster } = await allocateUniqueResumeTitle(
      supabase,
      user.id,
      parsed.data.title
    );
    const shouldBeMaster = parsed.data.is_master || !hasMaster;

    if (shouldBeMaster) {
      await supabase
        .from("resumes")
        .update({ is_master: false })
        .eq("user_id", user.id);
    }

    const { data, error } = await supabase
      .from("resumes")
      .insert({
        user_id: user.id,
        title: uniqueTitle,
        role_target: parsed.data.role_target,
        is_master: shouldBeMaster,
        content,
      })
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Could not create resume." }, { status: 500 });
    }

    return NextResponse.json({ resume: data });
  } catch {
    return NextResponse.json(
      { error: "Could not create your resume right now. Please try again." },
      { status: 500 }
    );
  }
}
