import "server-only";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type MemoryBucket = {
  windowStartMs: number;
  count: number;
};

const memoryBuckets = new Map<string, MemoryBucket>();

export const USER_LIMIT_PER_MINUTE = 15;
export const IP_LIMIT_PER_MINUTE = 30;
export const RATE_LIMIT_WINDOW_SECONDS = 60;
const WINDOW_MS = RATE_LIMIT_WINDOW_SECONDS * 1000;
const MAX_MEMORY_BUCKETS = 2_000;

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size <= MAX_MEMORY_BUCKETS) return;
  for (const [key, bucket] of memoryBuckets.entries()) {
    if (now - bucket.windowStartMs >= WINDOW_MS) {
      memoryBuckets.delete(key);
    }
  }
}

export function checkMemoryBucket(
  key: string,
  maxRequests: number,
  now = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  pruneMemoryBuckets(now);
  const existing = memoryBuckets.get(key);

  if (!existing || now - existing.windowStartMs >= WINDOW_MS) {
    memoryBuckets.set(key, { windowStartMs: now, count: 1 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.windowStartMs + WINDOW_MS - now) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetMemoryRateLimits(): void {
  memoryBuckets.clear();
}

async function checkDbBucket(
  key: string,
  maxRequests: number
): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  const admin = getAdminSupabaseClient();
  if (!admin) return null;

  // Prefer atomic Postgres RPC when migration 004 is applied
  const { data: rpcData, error: rpcError } = await admin.rpc("consume_rate_limit", {
    p_bucket_key: key,
    p_max_requests: maxRequests,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });

  if (!rpcError && Array.isArray(rpcData) && rpcData[0]) {
    const row = rpcData[0] as {
      allowed?: boolean;
      retry_after_seconds?: number;
    };
    return {
      allowed: Boolean(row.allowed),
      retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
    };
  }

  // Legacy fallback if 004_phase1_security.sql has not been applied yet
  const now = new Date();
  const { data: existing, error } = await admin
    .from("rate_limit_buckets")
    .select("bucket_key, window_start, request_count")
    .eq("bucket_key", key)
    .maybeSingle();

  if (error) {
    return null;
  }

  if (!existing) {
    await admin.from("rate_limit_buckets").upsert({
      bucket_key: key,
      window_start: now.toISOString(),
      request_count: 1,
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const windowStartMs = new Date(existing.window_start).getTime();
  const elapsed = now.getTime() - windowStartMs;

  if (elapsed >= WINDOW_MS) {
    await admin
      .from("rate_limit_buckets")
      .update({ window_start: now.toISOString(), request_count: 1 })
      .eq("bucket_key", key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.request_count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - elapsed) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  await admin
    .from("rate_limit_buckets")
    .update({ request_count: existing.request_count + 1 })
    .eq("bucket_key", key);

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function enforceRateLimit(
  userId: string | null | undefined,
  ipAddress: string
): Promise<void> {
  const normalizedIp = ipAddress.trim() || "127.0.0.1";
  const ipKey = `ip:${normalizedIp}`;

  if (userId) {
    const userKey = `user:${userId}`;
    const [userCheck, ipCheck] = await Promise.all([
      checkDbBucket(userKey, USER_LIMIT_PER_MINUTE),
      checkDbBucket(ipKey, IP_LIMIT_PER_MINUTE),
    ]);

    const effectiveUser =
      userCheck ?? checkMemoryBucket(userKey, USER_LIMIT_PER_MINUTE);
    if (!effectiveUser.allowed) {
      throw new RateLimitError(
        `You are sending requests too quickly. Please wait ${effectiveUser.retryAfterSeconds} seconds and try again.`,
        effectiveUser.retryAfterSeconds
      );
    }

    const effectiveIp = ipCheck ?? checkMemoryBucket(ipKey, IP_LIMIT_PER_MINUTE);
    if (!effectiveIp.allowed) {
      throw new RateLimitError(
        `Too many requests from your network right now. Please wait ${effectiveIp.retryAfterSeconds} seconds and try again.`,
        effectiveIp.retryAfterSeconds
      );
    }
    return;
  }

  const ipCheck = await checkDbBucket(ipKey, IP_LIMIT_PER_MINUTE);
  const effectiveIp = ipCheck ?? checkMemoryBucket(ipKey, IP_LIMIT_PER_MINUTE);
  if (!effectiveIp.allowed) {
    throw new RateLimitError(
      `Too many requests from your network right now. Please wait ${effectiveIp.retryAfterSeconds} seconds and try again.`,
      effectiveIp.retryAfterSeconds
    );
  }
}
