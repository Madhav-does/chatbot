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

const USER_LIMIT_PER_MINUTE = 15;
const IP_LIMIT_PER_MINUTE = 30;
const WINDOW_MS = 60_000;

function checkMemoryBucket(key: string, maxRequests: number): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(key);

  if (!existing || now - existing.windowStartMs >= WINDOW_MS) {
    memoryBuckets.set(key, { windowStartMs: now, count: 1 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.windowStartMs + WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

async function checkDbBucket(key: string, maxRequests: number): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  const admin = getAdminSupabaseClient();
  if (!admin) return null;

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

export async function enforceRateLimit(userId: string, ipAddress: string): Promise<void> {
  const userKey = `user:${userId}`;
  const ipKey = `ip:${ipAddress}`;

  const [userCheck, ipCheck] = await Promise.all([
    checkDbBucket(userKey, USER_LIMIT_PER_MINUTE),
    checkDbBucket(ipKey, IP_LIMIT_PER_MINUTE),
  ]);

  const effectiveUser = userCheck ?? checkMemoryBucket(userKey, USER_LIMIT_PER_MINUTE);
  if (!effectiveUser.allowed) {
    throw new RateLimitError(
      `You are sending messages too quickly. Please wait ${effectiveUser.retryAfterSeconds} seconds and try again.`,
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
}
