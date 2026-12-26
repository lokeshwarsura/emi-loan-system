import { query } from "./db.js";
import { getClientIp, getUserAgent } from "./http.js";

// Explicit allowlist ensures secrets, passwords, PINs, OTPs, and financial amounts can never be logged
const ALLOWED_METADATA_KEYS = new Set([
  "reason",
  "stage",
  "role",
  "targetUsername",
  "revokedCount",
  "retryAfterSeconds",
  "lockoutSeconds",
  "action",
  "method",
  "isActive",
  "resetPassword",
  "resetPin",
  "unlock",
  "recoveryCodeUsed",
  "remainingRecoveryCodes",
]);

const sanitizeMetadata = (metadata) => {
  const safe = {};
  if (!metadata || typeof metadata !== "object") return safe;
  for (const [k, v] of Object.entries(metadata)) {
    if (!ALLOWED_METADATA_KEYS.has(k)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v === null) {
      safe[k] = typeof v === "string" ? v.slice(0, 120) : v;
    }
  }
  return safe;
};

export async function logSecurityEvent({
  eventType,
  userId = null,
  actorUserId = null,
  outcome = "info",
  req = null,
  metadata = {},
}) {
  const ip = req ? getClientIp(req) : null;
  const ua = req ? getUserAgent(req) : null;
  try {
    await query(
      `INSERT INTO security_audit_logs
         (event_type, user_id, actor_user_id, outcome, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        String(eventType).slice(0, 80),
        userId,
        actorUserId,
        outcome,
        ip,
        ua,
        JSON.stringify(sanitizeMetadata(metadata)),
      ]
    );
  } catch {
    // Audit logging failures must not leak secrets or crash error paths
  }
}
