import { query } from "./db.js";
import { sha256Hex } from "./crypto.js";

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 15;
const DEFAULT_BLOCK_MS = 15 * 60 * 1000;

export const makeRateBucket = (scope, rawKey) =>
  `${scope}:${sha256Hex(String(rawKey || "unknown").toLowerCase())}`;

export async function checkRateLimit(bucketKey, { nowMs = Date.now() } = {}) {
  const res = await query(
    `SELECT attempt_count, window_start, blocked_until
       FROM rate_limits
      WHERE bucket_key = $1`,
    [bucketKey]
  );
  if (res.rows.length === 0) return { allowed: true, retryAfterSeconds: 0, attempts: 0 };

  const row = res.rows[0];
  if (row.blocked_until) {
    const blockedMs = new Date(row.blocked_until).getTime();
    if (blockedMs > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((blockedMs - nowMs) / 1000),
        attempts: Number(row.attempt_count) || 0,
      };
    }
  }
  return {
    allowed: true,
    retryAfterSeconds: 0,
    attempts: Number(row.attempt_count) || 0,
  };
}

export async function recordRateFailure(
  bucketKey,
  {
    windowMs = DEFAULT_WINDOW_MS,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    blockMs = DEFAULT_BLOCK_MS,
    nowMs = Date.now(),
  } = {}
) {
  const nowIso = new Date(nowMs).toISOString();
  const res = await query(
    `SELECT attempt_count, window_start, blocked_until
       FROM rate_limits
      WHERE bucket_key = $1`,
    [bucketKey]
  );

  let nextCount = 1;
  let nextWindowStart = nowIso;
  if (res.rows.length > 0) {
    const prev = res.rows[0];
    const prevStart = new Date(prev.window_start).getTime();
    if (nowMs - prevStart <= windowMs) {
      nextCount = (Number(prev.attempt_count) || 0) + 1;
      nextWindowStart = prev.window_start;
    }
  }

  let blockedUntil = null;
  if (nextCount >= maxAttempts) {
    blockedUntil = new Date(nowMs + blockMs).toISOString();
  }

  await query(
    `INSERT INTO rate_limits (bucket_key, attempt_count, window_start, blocked_until, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (bucket_key) DO UPDATE
       SET attempt_count = EXCLUDED.attempt_count,
           window_start = EXCLUDED.window_start,
           blocked_until = EXCLUDED.blocked_until,
           updated_at = EXCLUDED.updated_at`,
    [bucketKey, nextCount, nextWindowStart, blockedUntil, nowIso]
  );

  return {
    attempts: nextCount,
    blocked: Boolean(blockedUntil),
    retryAfterSeconds: blockedUntil ? Math.ceil(blockMs / 1000) : 0,
  };
}

export async function resetRateLimit(bucketKey) {
  await query(`DELETE FROM rate_limits WHERE bucket_key = $1`, [bucketKey]);
}

// Progressive temporary account lockout (never permanently locks out the owner)
export function computeAccountLockoutMs(failedAttempts) {
  if (failedAttempts >= 15) return 15 * 60 * 1000; // 15 min
  if (failedAttempts >= 10) return 5 * 60 * 1000;  // 5 min
  if (failedAttempts >= 5) return 60 * 1000;       // 1 min
  return 0;
}

export function computeProgressiveDelayMs(failedAttempts) {
  if (failedAttempts <= 1) return 0;
  return Math.min(2000, (failedAttempts - 1) * 250);
}
