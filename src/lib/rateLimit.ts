export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private globalTimestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxTrackedKeys: number;
  private readonly globalMaxRequests: number;

  constructor(options?: {
    maxRequests?: number;
    windowMs?: number;
    maxTrackedKeys?: number;
    globalMaxRequests?: number;
  }) {
    this.maxRequests = options?.maxRequests ?? 20;
    this.windowMs = options?.windowMs ?? 10 * 60 * 1000;
    this.maxTrackedKeys = options?.maxTrackedKeys ?? 2_000;
    this.globalMaxRequests = options?.globalMaxRequests ?? 200;
  }

  get trackedKeyCount(): number {
    return this.buckets.size;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;

    // 1. Global circuit breaker protects API budget even under IP spoofing
    this.globalTimestamps = this.globalTimestamps.filter((ts) => ts > cutoff);
    if (this.globalTimestamps.length >= this.globalMaxRequests) {
      const oldestGlobal = this.globalTimestamps[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldestGlobal + this.windowMs - nowMs) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
      };
    }

    // 2. Per-client sliding window
    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      this.buckets.delete(key);
      this.buckets.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
      };
    }

    active.push(nowMs);
    this.globalTimestamps.push(nowMs);

    // Refresh insertion order for true LRU eviction
    this.buckets.delete(key);
    this.buckets.set(key, active);
    this.enforceHardCap(cutoff);

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSec: 0,
    };
  }

  private enforceHardCap(cutoff: number): void {
    if (this.buckets.size <= this.maxTrackedKeys) return;

    // First evict expired buckets
    for (const [bucketKey, timestamps] of this.buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.buckets.delete(bucketKey);
      } else {
        this.buckets.set(bucketKey, fresh);
      }
      if (this.buckets.size <= this.maxTrackedKeys) return;
    }

    // Hard LRU eviction if active unique keys still exceed maxTrackedKeys
    for (const oldestKey of this.buckets.keys()) {
      if (this.buckets.size <= this.maxTrackedKeys) break;
      this.buckets.delete(oldestKey);
    }
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const summarizeRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: parsePositiveInt(process.env.RATE_LIMIT_MAX_REQUESTS, 20),
  windowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 10 * 60 * 1000),
  globalMaxRequests: parsePositiveInt(process.env.RATE_LIMIT_GLOBAL_MAX, 200),
});
