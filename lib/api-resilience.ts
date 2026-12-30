// Server-only resilience helpers: API key pool rotation, quota detection,
// lightweight anti-abuse burst limiting, and short-lived response caching.
// Never import this module in client components.

type RateBucket = {
  count: number;
  resetAt: number;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const rateBuckets = new Map<string, RateBucket>();
const responseCache = new Map<string, CacheEntry<unknown>>();
let keyCursor = 0;

/**
 * Returns all configured Gemini API keys in priority order (deduplicated).
 * Supports:
 * - GOOGLE_API_KEY (primary)
 * - GOOGLE_API_KEY_BACKUP / GOOGLE_API_KEY_2 / GOOGLE_API_KEY_3
 * - GOOGLE_API_KEYS (comma-separated list)
 */
export function getGoogleApiKeys(): string[] {
  const candidates: string[] = [];
  const push = (raw: string | undefined) => {
    const trimmed = raw?.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  push(process.env.GOOGLE_API_KEY);
  push(process.env.GOOGLE_API_KEY_BACKUP);
  push(process.env.GOOGLE_API_KEY_BACKUP_1);
  push(process.env.GOOGLE_API_KEY_BACKUP_2);
  push(process.env.GOOGLE_API_KEY_BACKUP_3);
  push(process.env['GOOGLE_API_KEY_BACKUP-1']);
  push(process.env['GOOGLE_API_KEY_BACKUP-2']);
  push(process.env.GOOGLE_API_KEY_2);
  push(process.env.GOOGLE_API_KEY_3);

  const list = process.env.GOOGLE_API_KEYS;
  if (list) {
    for (const part of list.split(',')) {
      push(part);
    }
  }

  return candidates;
}

/**
 * Returns keys for Web Research: when GOOGLE_SEARCH_API_KEY is configured,
 * keeps it strictly isolated from live voice quota so web searches never
 * consume voice-call keys. Falls back to the main pool only if unset.
 */
export function getWebSearchApiKeys(): string[] {
  const searchKey = process.env.GOOGLE_SEARCH_API_KEY?.trim();
  if (searchKey) return [searchKey];
  return getGoogleApiKeys();
}

/**
 * Rotates starting index across multiple keys so concurrent visitors share
 * quota evenly instead of exhausting key #1 first.
 */
export function getRotatedKeys(keys: string[]): string[] {
  if (keys.length <= 1) return keys;
  const start = keyCursor % keys.length;
  keyCursor = (keyCursor + 1) % keys.length;
  return [...keys.slice(start), ...keys.slice(0, start)];
}

/** True when an error string/status looks like a quota, rate-limit, or overload issue. */
export function isQuotaOrRateLimitError(
  statusOrCode?: number | string | null,
  message?: string | null,
): boolean {
  const code = String(statusOrCode ?? '').toLowerCase();
  const msg = (message ?? '').toLowerCase();
  return (
    code === '429' ||
    code === '1011' ||
    msg.includes('resource_exhausted') ||
    msg.includes('exceeded your current quota') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('overloaded') ||
    msg.includes('billing')
  );
}

/** Extracts a best-effort client IP from Vercel/proxy headers. */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * Lightweight sliding-window burst limiter. Only blocks obvious spam/bot loops;
 * normal visitors chatting freely never trip it.
 */
export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey);

  // Periodic opportunistic cleanup to keep memory bounded.
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function getCachedValue<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number): void {
  if (responseCache.size > 200) {
    const now = Date.now();
    for (const [k, v] of responseCache) {
      if (v.expiresAt <= now) responseCache.delete(k);
    }
    if (responseCache.size > 200) {
      const oldest = responseCache.keys().next().value;
      if (oldest !== undefined) responseCache.delete(oldest);
    }
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}
