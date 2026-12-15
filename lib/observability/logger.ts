export type LogLevel = "info" | "warn" | "error";

const REDACTED_KEY_PATTERN =
  /email|phone|prompt|resume|token|password|apikey|api_key|secret|authorization|cookie|content|message|raw|answers/i;

function scrubString(value: string): string {
  const withoutEmails = value.replace(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[redacted-email]"
  );
  const withoutTokens = withoutEmails.replace(
    /(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{16,}|sb_secret_[0-9A-Za-z_-]{12,}|eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z._-]+)/g,
    "[redacted-secret]"
  );
  return withoutTokens.slice(0, 240);
}

export function sanitizeLogMeta(
  meta?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const cleaned: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(meta)) {
    if (REDACTED_KEY_PATTERN.test(key)) {
      cleaned[key] = "[redacted]";
      continue;
    }
    if (typeof val === "string") {
      cleaned[key] = scrubString(val);
    } else if (typeof val === "number" || typeof val === "boolean" || val === null) {
      cleaned[key] = val;
    } else if (Array.isArray(val)) {
      cleaned[key] = `[array:${val.length}]`;
    } else if (typeof val === "object") {
      cleaned[key] = "[object]";
    }
  }

  return cleaned;
}

export function logEvent(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(meta ? { meta: sanitizeLogMeta(meta) } : {}),
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
