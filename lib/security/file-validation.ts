import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";

export type AllowedResumeExt = "pdf" | "docx" | "jpg" | "jpeg" | "png" | "txt";

export type FileValidationResult =
  | {
      ok: true;
      ext: AllowedResumeExt;
      mimeType: string;
      safeName: string;
    }
  | {
      ok: false;
      error: string;
    };

const ALLOWED_EXTENSIONS = new Set<string>(["pdf", "docx", "jpg", "jpeg", "png", "txt"]);

export function sanitizeFileName(rawName: string): string {
  return rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "resume";
}

function isPdfBuffer(buf: Buffer): boolean {
  const head = buf.subarray(0, 16).toString("latin1").trimStart();
  return head.startsWith("%PDF-");
}

function isDocxBuffer(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // ZIP local file header PK\x03\x04
  const hasZipMagic =
    buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (!hasZipMagic) return false;
  // Confirm OOXML structure markers so arbitrary ZIPs are rejected
  return buf.includes("[Content_Types].xml") || buf.includes("word/");
}

function isPngBuffer(buf: Buffer): boolean {
  if (buf.length < 8) return false;
  return (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isJpegBuffer(buf: Buffer): boolean {
  if (buf.length < 3) return false;
  return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isSafeUtf8TextBuffer(buf: Buffer): boolean {
  if (buf.includes(0x00)) return false;
  if (isPdfBuffer(buf) || isPngBuffer(buf) || isJpegBuffer(buf)) return false;
  if (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b) return false; // PK zip
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return false; // MZ exe
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return decoded.trim().length > 0;
  } catch {
    return false;
  }
}

export function validateUploadedResumeFile(params: {
  name: string;
  size: number;
  buffer: Buffer;
}): FileValidationResult {
  const { name, size, buffer } = params;

  if (size <= 0 || buffer.length === 0) {
    return { ok: false, error: "The selected file is empty." };
  }

  if (size > MAX_FILE_SIZE_BYTES || buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: "File is too large. Maximum allowed size is 5 MB.",
    };
  }

  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (ext === "doc") {
    return {
      ok: false,
      error:
        "Old .DOC files are not supported. Please open your file in Word or Google Docs and save it as .DOCX or .PDF, then upload again.",
    };
  }

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: "Unsupported file type. Please upload PDF, DOCX, JPG, JPEG, PNG, or TXT.",
    };
  }

  const safeName = sanitizeFileName(name);
  const typedExt = ext as AllowedResumeExt;

  if (typedExt === "pdf") {
    if (!isPdfBuffer(buffer)) {
      return {
        ok: false,
        error: "File content does not match a valid PDF document.",
      };
    }
    return { ok: true, ext: "pdf", mimeType: "application/pdf", safeName };
  }

  if (typedExt === "docx") {
    if (!isDocxBuffer(buffer)) {
      return {
        ok: false,
        error: "File content does not match a valid .DOCX document.",
      };
    }
    return {
      ok: true,
      ext: "docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      safeName,
    };
  }

  if (typedExt === "png") {
    if (!isPngBuffer(buffer)) {
      return {
        ok: false,
        error: "File content does not match a valid PNG image.",
      };
    }
    return { ok: true, ext: "png", mimeType: "image/png", safeName };
  }

  if (typedExt === "jpg" || typedExt === "jpeg") {
    if (!isJpegBuffer(buffer)) {
      return {
        ok: false,
        error: "File content does not match a valid JPEG image.",
      };
    }
    return { ok: true, ext: typedExt, mimeType: "image/jpeg", safeName };
  }

  if (!isSafeUtf8TextBuffer(buffer)) {
    return {
      ok: false,
      error: "File content must be non-empty plain UTF-8 text.",
    };
  }

  return { ok: true, ext: "txt", mimeType: "text/plain", safeName };
}
