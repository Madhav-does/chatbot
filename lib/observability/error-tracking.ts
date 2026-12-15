import "server-only";
import { logEvent } from "@/lib/observability/logger";

export function isErrorTrackingEnabled(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim() ?? "";
  return dsn.length > 0 && dsn.startsWith("https://");
}

function parseSentryDsn(dsn: string): { endpoint: string; authHeader: string } | null {
  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\//, "");
    const publicKey = parsed.username;
    if (!projectId || !publicKey) return null;
    return {
      endpoint: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`,
      authHeader: `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=candidate-ai/0.1.0`,
    };
  } catch {
    return null;
  }
}

/**
 * Sentry-ready error hook (off by default unless SENTRY_DSN is set).
 * Never emits PII such as emails, prompts, or resume contents.
 */
export function captureServerError(
  context: string,
  err: unknown,
  meta?: Record<string, unknown>
): void {
  const errorName = err instanceof Error ? err.name : "UnknownError";
  const statusCode =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";

  logEvent("error", "server.error", {
    context,
    errorName,
    errorCode: statusCode || undefined,
    ...meta,
  });

  if (!isErrorTrackingEnabled()) return;

  const target = parseSentryDsn(process.env.SENTRY_DSN!.trim());
  if (!target) return;

  const eventId = crypto.randomUUID().replace(/-/g, "");
  const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() });
  const itemHeader = JSON.stringify({ type: "event" });
  const itemBody = JSON.stringify({
    event_id: eventId,
    level: "error",
    platform: "node",
    transaction: context,
    exception: {
      values: [
        {
          type: errorName,
          value: statusCode ? `${context} (${statusCode})` : context,
        },
      ],
    },
    extra: meta,
  });

  // Fire-and-forget envelope delivery when SENTRY_DSN is explicitly configured
  void fetch(target.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-sentry-envelope",
      "X-Sentry-Auth": target.authHeader,
    },
    body: `${header}\n${itemHeader}\n${itemBody}\n`,
    signal: AbortSignal.timeout(2_500),
  }).catch(() => {
    // Never throw from error tracking
  });
}
