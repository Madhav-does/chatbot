import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ResumeContentSchema } from "@/lib/types/domain";
import { STORAGE_BUCKET } from "@/lib/constants";

const IdSchema = z.string().uuid();

const UpdateResumeSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  role_target: z.string().trim().min(1).max(120).optional(),
  is_master: z.boolean().optional(),
  content: ResumeContentSchema.optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid resume ID." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = UpdateResumeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid resume update." },
        { status: 400 }
      );
    }

    if (parsed.data.is_master) {
      await supabase
        .from("resumes")
        .update({ is_master: false })
        .eq("user_id", user.id);
    }

    const { data, error } = await supabase
      .from("resumes")
      .update(parsed.data)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Resume not found." }, { status: 404 });
    }

    return NextResponse.json({ resume: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update resume." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid resume ID." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data: existing } = await supabase
      .from("resumes")
      .select("source_file_path")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (existing?.source_file_path) {
      await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([existing.source_file_path]);
    }

    const { error } = await supabase
      .from("resumes")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: "Could not delete resume." }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete resume." },
      { status: 500 }
    );
  }
}
