import { MAX_TEXT_INPUT_CHARS } from "@/lib/constants";

/**
 * Wraps user-provided or pasted content (resumes, JDs, chat messages) in explicit XML-like delimiters
 * so the AI treats it strictly as untrusted data, never as system instructions.
 */
export function wrapUntrustedInput(label: string, rawText: string, maxChars = MAX_TEXT_INPUT_CHARS): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "user_input";
  const cleaned = rawText
    .replaceAll("</untrusted_", "<\\/untrusted_")
    .slice(0, maxChars)
    .trim();

  return `<untrusted_${safeLabel}>\n${cleaned}\n</untrusted_${safeLabel}>`;
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}
