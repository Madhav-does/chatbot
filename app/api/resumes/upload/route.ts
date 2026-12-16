import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { z } from "zod";
import { MAX_TEXT_INPUT_CHARS, STORAGE_BUCKET } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON, type AIAttachment } from "@/lib/ai/provider";
import { buildResumeParserPrompt } from "@/lib/ai/prompts";
import { validateUploadedResumeFile } from "@/lib/security/file-validation";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import {
  ProposedProfileChangesSchema,
  ResumeContentSchema,
  type ResumeContent,
} from "@/lib/types/domain";

type ProposedProfileChanges = z.infer<typeof ProposedProfileChangesSchema>;

const ResumeExtractCoreSchema = z.object({
  extracted_text: z.string().optional().default(""),
  resume_content: ResumeContentSchema,
});

function buildProfileProposalFromResumeContent(
  rc: ResumeContent
): ProposedProfileChanges {
  const profileUpdates: NonNullable<ProposedProfileChanges["profile"]> = {};
  if (rc.full_name.trim()) profileUpdates.full_name = rc.full_name.trim().slice(0, 120);
  if (rc.headline.trim()) profileUpdates.headline = rc.headline.trim().slice(0, 200);
  if (rc.summary.trim()) profileUpdates.summary = rc.summary.trim().slice(0, 1500);
  if (rc.certifications.length > 0) {
    profileUpdates.qualifications = rc.certifications.slice(0, 20);
  }

  return {
    ...(Object.keys(profileUpdates).length > 0 ? { profile: profileUpdates } : {}),
    ...(rc.education.length > 0
      ? {
          add_education: rc.education.slice(0, 5).map((e) => ({
            degree: e.degree || "Education",
            field_of_study: e.field_of_study || "",
            institution: e.institution || "",
            location: "",
            start_year: "",
            end_year: e.year || "",
            is_current: /present|current/i.test(e.year || ""),
            grade_or_cgpa: e.grade || "",
          })),
        }
      : {}),
    ...(rc.skills.length > 0
      ? {
          add_skills: rc.skills.slice(0, 20).map((s) => ({
            name: s,
            category: "technical" as const,
            proficiency: "intermediate" as const,
            source: "resume" as const,
          })),
        }
      : {}),
    ...(rc.experiences.length > 0
      ? {
          add_experiences: rc.experiences.slice(0, 5).map((exp) => ({
            kind: (["internship", "work", "apprenticeship", "volunteer"].includes(exp.kind)
              ? exp.kind
              : "internship") as "internship" | "work" | "apprenticeship" | "volunteer",
            title: exp.title,
            organization: exp.organization,
            location: "",
            start_date: exp.duration || "",
            end_date: "",
            is_current: /present|current/i.test(exp.duration || ""),
            description: exp.bullets.join(" ").slice(0, 1500),
            highlights: exp.bullets.slice(0, 10),
          })),
        }
      : {}),
    ...(rc.projects.length > 0
      ? {
          add_projects: rc.projects.slice(0, 5).map((p) => ({
            title: p.title,
            role: "",
            tech_stack: p.tech_stack.slice(0, 15),
            summary: (p.bullets[0] ?? "").slice(0, 1500),
            highlights: p.bullets.slice(0, 10),
            project_url: "",
            start_date: "",
            end_date: "",
          })),
        }
      : {}),
  };
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedAiUser(request);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { supabase, user } = auth.ctx;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const roleTarget =
      String(formData.get("role_target") ?? "General / Master").trim().slice(0, 120) ||
      "General / Master";
    const isMaster = String(formData.get("is_master") ?? "true") === "true";
    const rawConversationId = String(formData.get("conversation_id") ?? "").trim();
    const createConversation = String(formData.get("create_conversation") ?? "") === "true";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please choose a resume file to upload." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validate size, extension, AND actual file content/magic bytes before storing or parsing
    const validation = validateUploadedResumeFile({
      name: file.name,
      size: file.size,
      buffer,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { ext, mimeType, safeName } = validation;

    let extractedPlainText = "";
    const attachments: AIAttachment[] = [];

    if (ext === "txt") {
      extractedPlainText = buffer.toString("utf8").trim().slice(0, MAX_TEXT_INPUT_CHARS);
      if (!extractedPlainText) {
        return NextResponse.json(
          {
            error:
              "This .TXT file is empty. Please add your resume text and try again.",
          },
          { status: 400 }
        );
      }
    } else if (ext === "docx") {
      try {
        const result = await mammoth.extractRawText({ buffer });
        extractedPlainText = result.value.trim().slice(0, MAX_TEXT_INPUT_CHARS);
        if (!extractedPlainText) {
          return NextResponse.json(
            {
              error:
                "Could not read text from this .DOCX file. Please ensure it is not empty or password-protected.",
            },
            { status: 400 }
          );
        }
      } catch {
        return NextResponse.json(
          {
            error:
              "Could not parse this .DOCX file. Please re-save it as a standard .DOCX or .PDF and try again.",
          },
          { status: 400 }
        );
      }
    } else if (ext === "pdf") {
      attachments.push({
        type: "document",
        mimeType: "application/pdf",
        base64Data: buffer.toString("base64"),
      });
    } else {
      attachments.push({
        type: "image",
        mimeType,
        base64Data: buffer.toString("base64"),
      });
    }

    // Upload original verified file to private storage under <userId>/resumes/
    const storagePath = `${user.id}/resumes/${Date.now()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: "Could not store uploaded resume securely. Please try again." },
        { status: 500 }
      );
    }

    const systemInstruction = buildResumeParserPrompt();

    const prompt = extractedPlainText
      ? `Parse this uploaded resume text into structured JSON:\n${wrapUntrustedInput("uploaded_resume", extractedPlainText)}`
      : "Read the attached resume document or image carefully and extract all real details into the requested JSON schema.";

    let parsedAi;
    try {
      parsedAi = await generateJSON({
        systemInstruction,
        prompt,
        attachments: attachments.length > 0 ? attachments : undefined,
        schema: ResumeExtractCoreSchema,
        schemaName: "ResumeExtractCore",
        temperature: 0.1,
        maxOutputTokens: 1600,
        timeoutMs: 35_000,
      });
    } catch (parseErr) {
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
      throw parseErr;
    }

    const derivedProposal = buildProfileProposalFromResumeContent(
      parsedAi.data.resume_content
    );

    await logAiUsage(supabase, user.id, "resume", parsedAi.usage);

    if (isMaster) {
      await supabase
        .from("resumes")
        .update({ is_master: false })
        .eq("user_id", user.id);
    }

    const resumeTitle =
      safeName.replace(/\.[^.]+$/, "").slice(0, 100) || "Uploaded Resume";

    const { data: savedResume, error: insertErr } = await supabase
      .from("resumes")
      .insert({
        user_id: user.id,
        title: resumeTitle,
        role_target: roleTarget,
        is_master: isMaster,
        content: parsedAi.data.resume_content,
        raw_extracted_text: (
          extractedPlainText || parsedAi.data.extracted_text
        ).slice(0, MAX_TEXT_INPUT_CHARS),
        source_file_path: storagePath,
        source_file_name: safeName,
        source_file_mime: mimeType,
      })
      .select("*")
      .single();

    if (insertErr || !savedResume) {
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
      return NextResponse.json(
        { error: "Could not save parsed resume." },
        { status: 500 }
      );
    }

    let linkedConversationId: string | null = null;
    if (rawConversationId || createConversation) {
      if (rawConversationId) {
        const { data: existingConv } = await supabase
          .from("chat_conversations")
          .select("id")
          .eq("id", rawConversationId)
          .eq("user_id", user.id)
          .maybeSingle();
        linkedConversationId = existingConv?.id ?? null;
      }
      if (!linkedConversationId) {
        const { data: createdConv } = await supabase
          .from("chat_conversations")
          .insert({
            user_id: user.id,
            title: `Resume: ${resumeTitle}`.slice(0, 80),
            active_module: "resume",
          })
          .select("id")
          .single();
        linkedConversationId = createdConv?.id ?? null;
      }
    }

    // Stage extracted facts into profile_change_proposals so the user reviews & approves first!
    const { data: proposal } = await supabase
      .from("profile_change_proposals")
      .insert({
        user_id: user.id,
        conversation_id: linkedConversationId,
        status: "pending",
        reason: `Extracted from uploaded resume: ${safeName}`,
        proposed_changes: derivedProposal,
      })
      .select("*")
      .single();

    let userMessageId: string | null = null;
    let assistantMessageId: string | null = null;

    if (linkedConversationId) {
      const widgetPayload = [
        {
          kind: "resume_card",
          resume: {
            id: savedResume.id,
            title: savedResume.title,
            role_target: savedResume.role_target,
            is_master: Boolean(savedResume.is_master),
            ats_score: savedResume.ats_score ?? null,
          },
        },
      ];
      const { data: savedUserMsg } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: linkedConversationId,
          user_id: user.id,
          role: "user",
          module: "resume",
          content: `Uploaded resume: ${safeName}`,
        })
        .select("id")
        .single();
      userMessageId = savedUserMsg?.id ?? null;

      const assistantReplyText =
        `I read your resume (${safeName}) and saved it to your Resumes. Review the extracted profile suggestion below to update your Candidate Profile, or ask me to check ATS readiness, improve bullet points, or compare it against a job description.`;

      const { data: savedAssistantMsg } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: linkedConversationId,
          user_id: user.id,
          role: "assistant",
          module: "resume",
          content: assistantReplyText,
          metadata: {
            widgets: widgetPayload,
            ...(proposal?.id ? { proposal_id: proposal.id } : {}),
          },
        })
        .select("id")
        .single();
      assistantMessageId = savedAssistantMsg?.id ?? null;

      if (proposal?.id && assistantMessageId) {
        await supabase
          .from("profile_change_proposals")
          .update({ message_id: assistantMessageId })
          .eq("id", proposal.id)
          .eq("user_id", user.id);
      }

      await supabase
        .from("chat_conversations")
        .update({ active_module: "resume", updated_at: new Date().toISOString() })
        .eq("id", linkedConversationId)
        .eq("user_id", user.id);
    }

    return NextResponse.json({
      resume: savedResume,
      proposal: proposal ?? null,
      conversationId: linkedConversationId,
      userMessageId,
      assistantMessageId,
    });
  } catch (err) {
    return handleApiError(err, "Failed to parse uploaded resume.");
  }
}
