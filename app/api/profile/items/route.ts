import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  EducationInputSchema,
  ExperienceInputSchema,
  ProjectInputSchema,
  SkillInputSchema,
} from "@/lib/types/domain";

const AddItemSchema = z.discriminatedUnion("section", [
  z.object({ section: z.literal("education"), data: EducationInputSchema }),
  z.object({ section: z.literal("skill"), data: SkillInputSchema }),
  z.object({ section: z.literal("experience"), data: ExperienceInputSchema }),
  z.object({ section: z.literal("project"), data: ProjectInputSchema }),
]);

const DeleteItemSchema = z.object({
  section: z.enum(["education", "skill", "experience", "project"]),
  id: z.string().uuid(),
});

const TABLE_BY_SECTION = {
  education: "candidate_education",
  skill: "candidate_skills",
  experience: "candidate_experiences",
  project: "candidate_projects",
} as const;

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = AddItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid item details." },
        { status: 400 }
      );
    }

    const table = TABLE_BY_SECTION[parsed.data.section];
    const row: Record<string, unknown> = { ...parsed.data.data, user_id: user.id };

    const { data, error } =
      parsed.data.section === "skill"
        ? await supabase
            .from("candidate_skills")
            .upsert(row, { onConflict: "user_id,name" })
            .select("*")
            .single()
        : await supabase.from(table).insert(row).select("*").single();

    if (error) {
      return NextResponse.json(
        { error: `Could not add ${parsed.data.section}: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ item: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add item." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = DeleteItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid delete request." }, { status: 400 });
    }

    const table = TABLE_BY_SECTION[parsed.data.section];
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("id", parsed.data.id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: "Could not remove item." }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove item." },
      { status: 500 }
    );
  }
}
