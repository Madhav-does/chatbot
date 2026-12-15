import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { MAX_TEXT_INPUT_CHARS, STORAGE_BUCKET } from "@/lib/constants";
import { handleApiError, logAiUsage, requireAuthorizedAiUser } from "@/lib/ai/guard";
import { generateJSON, type AIAttachment } from "@/lib/ai/provider";
import { AI_BEHAVIOUR_RULES } from "@/lib/ai/prompts";
import { validateUploadedResumeFile } from "@/lib/security/file-validation";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import { ResumeParsedOutputSchema } from "@/lib/types/domain";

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
      extractedPlainText = buffer.toString("utf8").slice(0, MAX_TEXT_INPUT_CHARS);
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

    const systemInstruction = [
      "You are the Resume Parser for Candidate AI.",
      AI_BEHAVIOUR_RULES,
      "Extract ONLY facts actually visible in the uploaded resume file. Do NOT invent employers, dates, percentages, or skills. Leave unknown fields empty or omit them.",
      "Also populate profile_proposal with the extracted profile fields, education, skills, experiences, and projects so the candidate can confirm before saving to their master profile.",
    ].join("\n\n");

    const prompt = extractedPlainText
      ? `Parse this uploaded resume text into structured JSON:\n${wrapUntrustedInput("uploaded_resume", extractedPlainText)}`
      : "Read the attached resume document or image carefully and extract all real details into the requested JSON schema.";

    const parsedAi = await generateJSON({
      systemInstruction,
      prompt,
      attachments: attachments.length > 0 ? attachments : undefined,
      schema: ResumeParsedOutputSchema,
      schemaName: "ResumeParsedOutput",
      temperature: 0.1,
    });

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
      return NextResponse.json(
        { error: "Could not save parsed resume." },
        { status: 500 }
      );
    }

    // Stage extracted facts into profile_change_proposals so the user reviews & approves first!
    const { data: proposal } = await supabase
      .from("profile_change_proposals")
      .insert({
        user_id: user.id,
        status: "pending",
        reason: `Extracted from uploaded resume: ${safeName}`,
        proposed_changes: parsedAi.data.profile_proposal,
      })
      .select("*")
      .single();

    return NextResponse.json({
      resume: savedResume,
      proposal: proposal ?? null,
    });
  } catch (err) {
    return handleApiError(err, "Failed to parse uploaded resume.");
  }
}
