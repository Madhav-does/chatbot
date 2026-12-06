import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { generateResumeDocx, generateResumePdf } from "@/lib/resumes/export";
import { ResumeContentSchema } from "@/lib/types/domain";

const IdSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid resume ID." }, { status: 400 });
    }

    const format = new URL(request.url).searchParams.get("format") ?? "pdf";
    if (format !== "pdf" && format !== "docx") {
      return NextResponse.json(
        { error: "Format must be pdf or docx." },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { data: resume } = await supabase
      .from("resumes")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!resume) {
      return NextResponse.json({ error: "Resume not found." }, { status: 404 });
    }

    const content = ResumeContentSchema.parse(resume.content ?? {});
    const safeFileName =
      resume.title.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "resume";

    if (format === "docx") {
      const buf = await generateResumeDocx(resume.title, content);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${safeFileName}.docx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const pdfBytes = await generateResumePdf(resume.title, content);
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFileName}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export resume." },
      { status: 500 }
    );
  }
}
