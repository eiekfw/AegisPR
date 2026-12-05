interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_BUCKETS = 500;

function pruneExpiredBuckets(now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (now >= bucket.resetAt) {
      buckets.delete(key);
    }
  }
  // Hard cap eviction if still above threshold under distributed flood
  if (buckets.size > MAX_TRACKED_BUCKETS) {
    const excess = buckets.size - MAX_TRACKED_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetInSeconds: number;
}

export function checkRateLimit(
  identifier: string,
  limit = Number(process.env.RATE_LIMIT_MAX_PER_HOUR || 15),
  windowMs = 60 * 60 * 1000
): RateLimitResult {
  const now = Date.now();
  if (buckets.size >= 100) {
    pruneExpiredBuckets(now);
  }
  const existing = buckets.get(identifier);

  if (!existing || now >= existing.resetAt) {
    const resetAt = now + windowMs;
    buckets.set(identifier, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      limit,
      resetInSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      limit,
      resetInSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    limit,
    resetInSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
