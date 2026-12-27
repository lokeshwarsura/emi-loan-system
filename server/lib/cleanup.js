import { getPool, query, withTransaction } from "./db.js";

const BATCH_SIZE = 500;
const TIME_BUDGET_MS = 8000;
const LOCK_KEY = 732014001;
const HOUR_MS = 60 * 60 * 1000;
export const MIN_AUDIT_RETENTION_DAYS = 30;

// Audit logs are security records, so they are only deleted when a retention period is
// configured, and never anything newer than 30 days. Anything else means "keep everything".
export function auditRetentionDays() {
  const days = Number(process.env.AUDIT_LOG_RETENTION_DAYS);
  return Number.isInteger(days) && days >= MIN_AUDIT_RETENTION_DAYS ? days : null;
}

const before = (nowMs, hours) => new Date(nowMs - hours * HOUR_MS).toISOString();
const count = (res) => res.rowCount ?? res.affectedRows ?? 0;

// These are the only tables cleanup deletes from. Users, credentials, TOTP data and migration
// records are deliberately absent.
const STEPS = [
  {
    key: "sessions",
    // Expiry and revocation cannot be undone, so these can never be used again
    deleteBatch: async (nowMs, batchSize) =>
      count(
        await query(
          `DELETE FROM sessions
            WHERE id IN (SELECT id FROM sessions
                          WHERE expires_at < $1 OR revoked_at < $1
                          ORDER BY expires_at
                          LIMIT $2)`,
          [before(nowMs, 1), batchSize]
        )
      ),
  },
  {
    key: "rateLimits",
    // Idle for a day and not currently blocking (windows and blocks last 15 minutes at most).
    // The outer test is repeated so a record updated mid-statement is kept.
    deleteBatch: async (nowMs, batchSize) =>
      count(
        await query(
          `DELETE FROM rate_limits
            WHERE bucket_key IN (SELECT bucket_key FROM rate_limits
                                  WHERE updated_at < $1
                                    AND (blocked_until IS NULL OR blocked_until < $2)
                                  ORDER BY updated_at
                                  LIMIT $3)
              AND updated_at < $1
              AND (blocked_until IS NULL OR blocked_until < $2)`,
          [before(nowMs, 24), new Date(nowMs).toISOString(), batchSize]
        )
      ),
  },
  {
    key: "auditLogs",
    enabled: () => auditRetentionDays() !== null,
    deleteBatch: async (nowMs, batchSize) =>
      count(
        await query(
          `DELETE FROM security_audit_logs
            WHERE id IN (SELECT id FROM security_audit_logs
                          WHERE created_at < $1
                          ORDER BY created_at
                          LIMIT $2)`,
          [before(nowMs, auditRetentionDays() * 24), batchSize]
        )
      ),
  },
];

const TABLES = { sessions: "sessions", rateLimits: "rate_limits", auditLogs: "security_audit_logs" };

// Plain VACUUM lets PostgreSQL reuse the freed space; it does not promise a smaller size in
// Neon. Never VACUUM FULL. It cannot run inside a transaction.
async function vacuum(tables) {
  const client = await getPool().connect();
  try {
    for (const table of tables) await client.query(`VACUUM (ANALYZE) ${table}`);
  } finally {
    client.release();
  }
}

export async function runCleanup({ now = () => Date.now(), batchSize = BATCH_SIZE } = {}) {
  // The lock lasts as long as this transaction, so it is released even if the function dies,
  // and it works through Neon's transaction-mode pooler
  const result = await withTransaction(async (lock) => {
    const locked = await lock.query("SELECT pg_try_advisory_xact_lock($1) AS locked", [LOCK_KEY]);
    if (!locked.rows[0]?.locked) return { ran: false, reason: "already_running" };

    const deleted = { sessions: 0, rateLimits: 0, auditLogs: 0 };
    const failed = [];
    const startedAt = Date.now();

    for (const step of STEPS) {
      if (step.enabled && !step.enabled()) continue;
      try {
        // Anything left when time runs out is picked up by the next run
        while (Date.now() - startedAt <= TIME_BUDGET_MS) {
          const removed = await step.deleteBatch(now(), batchSize);
          deleted[step.key] += removed;
          if (removed < batchSize) break;
        }
      } catch (err) {
        // One failing table must not stop the others
        failed.push({ step: step.key, code: String(err?.code || "UNKNOWN").slice(0, 20) });
      }
    }
    return { ran: true, deleted, failed };
  });

  const changed = Object.keys(TABLES).filter((key) => result.deleted?.[key] > 0);
  if (changed.length > 0) {
    try {
      await vacuum(changed.map((key) => TABLES[key]));
    } catch {
      // Autovacuum will still reclaim the space
    }
  }
  return result;
}
