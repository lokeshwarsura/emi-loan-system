import crypto from "node:crypto";
import { query } from "../lib/db.js";
import { hashSecret } from "../lib/crypto.js";
import { logSecurityEvent } from "../lib/audit.js";
import { readJsonBody, sendJson } from "../lib/http.js";
import { revokeAllUserSessions } from "../lib/session.js";
import {
  EMAIL_PATTERN,
  PIN_PATTERN,
  USERNAME_PATTERN,
  isUuid,
  normalizeEmail,
  normalizeUsername,
  validatePasswordStrength,
} from "../lib/validation.js";
import { requireAuthenticated } from "./auth.js";

const requireAdmin = async (req, res, { requireCsrf = false } = {}) => {
  const loaded = await requireAuthenticated(req, res, { requireCsrf });
  if (!loaded) return null;
  if (loaded.user.role !== "admin") {
    await logSecurityEvent({
      eventType: "admin_access_denied",
      userId: loaded.user.id,
      outcome: "blocked",
      req,
    });
    sendJson(res, 403, { ok: false, error: "Administrator privileges required." });
    return null;
  }
  return loaded;
};

// GET /api/admin/users
export async function handleAdminListUsers(req, res) {
  const loaded = await requireAdmin(req, res);
  if (!loaded) return;

  const usersRes = await query(
    `SELECT id, username, email, role, is_active, totp_enabled,
            failed_login_attempts, locked_until, last_login_at, created_at, updated_at
       FROM users
      ORDER BY created_at ASC`
  );
  sendJson(res, 200, { ok: true, users: usersRes.rows });
}

// POST /api/admin/users — admin-only account creation (no public registration)
export async function handleAdminCreateUser(req, res) {
  const loaded = await requireAdmin(req, res, { requireCsrf: true });
  if (!loaded) return;

  const body = await readJsonBody(req);
  const username = normalizeUsername(body.username);
  const email = normalizeEmail(body.email);
  const role = body.role === "admin" ? "admin" : "user";
  const password = String(body.password ?? "");
  const pin = String(body.pin ?? "");

  if (!USERNAME_PATTERN.test(username)) {
    sendJson(res, 400, { ok: false, error: "Username must be 3–40 lowercase letters, digits, ., _, or -." });
    return;
  }
  if (!EMAIL_PATTERN.test(email)) {
    sendJson(res, 400, { ok: false, error: "Provide a valid email address." });
    return;
  }
  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.ok) {
    sendJson(res, 400, { ok: false, error: pwCheck.error });
    return;
  }
  if (!PIN_PATTERN.test(pin)) {
    sendJson(res, 400, { ok: false, error: "PIN must be exactly 4 numeric digits." });
    return;
  }

  const passwordHash = await hashSecret(password);
  const pinHash = await hashSecret(pin);
  const userId = crypto.randomUUID();

  try {
    await query(
      `INSERT INTO users (id, username, email, role, password_hash, pin_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, username, email, role, passwordHash, pinHash]
    );
  } catch (err) {
    if (err?.code === "23505") {
      sendJson(res, 409, { ok: false, error: "Username or email already exists." });
      return;
    }
    throw err;
  }

  await logSecurityEvent({
    eventType: "admin_user_created",
    userId,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { role, targetUsername: username },
  });

  sendJson(res, 201, {
    ok: true,
    user: { id: userId, username, email, role, isActive: true },
  });
}

// PATCH /api/admin/users/:id — enable/disable, reset password/PIN, unlock, revoke sessions
export async function handleAdminUpdateUser(req, res, targetUserId) {
  const loaded = await requireAdmin(req, res, { requireCsrf: true });
  if (!loaded) return;
  if (!isUuid(targetUserId)) {
    sendJson(res, 400, { ok: false, error: "Invalid user identifier." });
    return;
  }

  const body = await readJsonBody(req);
  const updates = [];
  const params = [targetUserId];
  const addParam = (val) => {
    params.push(val);
    return `$${params.length}`;
  };
  let shouldRevokeSessions = false;
  const auditMeta = {};

  if (typeof body.isActive === "boolean") {
    if (targetUserId === loaded.user.id && body.isActive === false) {
      sendJson(res, 400, { ok: false, error: "Administrators cannot disable their own active account." });
      return;
    }
    updates.push(`is_active = ${addParam(body.isActive)}`);
    auditMeta.isActive = body.isActive;
    if (!body.isActive) shouldRevokeSessions = true;
  }

  if (body.role === "admin" || body.role === "user") {
    if (targetUserId === loaded.user.id && body.role !== "admin") {
      sendJson(res, 400, { ok: false, error: "Administrators cannot demote their own account." });
      return;
    }
    updates.push(`role = ${addParam(body.role)}`);
    auditMeta.role = body.role;
  }

  if (body.newPassword !== undefined) {
    const pwCheck = validatePasswordStrength(String(body.newPassword));
    if (!pwCheck.ok) {
      sendJson(res, 400, { ok: false, error: pwCheck.error });
      return;
    }
    updates.push(`password_hash = ${addParam(await hashSecret(String(body.newPassword)))}`);
    updates.push(`password_changed_at = NOW()`);
    shouldRevokeSessions = true;
    auditMeta.resetPassword = true;
  }

  if (body.newPin !== undefined) {
    const pin = String(body.newPin);
    if (!PIN_PATTERN.test(pin)) {
      sendJson(res, 400, { ok: false, error: "PIN must be exactly 4 numeric digits." });
      return;
    }
    updates.push(`pin_hash = ${addParam(await hashSecret(pin))}`);
    updates.push(`pin_changed_at = NOW()`);
    shouldRevokeSessions = true;
    auditMeta.resetPin = true;
  }

  if (body.unlock === true) {
    updates.push(`failed_login_attempts = 0`);
    updates.push(`locked_until = NULL`);
    auditMeta.unlock = true;
  }

  if (body.revokeSessions === true) {
    shouldRevokeSessions = true;
  }

  if (updates.length === 0 && !shouldRevokeSessions) {
    sendJson(res, 400, { ok: false, error: "No valid account updates provided." });
    return;
  }

  let updatedUser;
  if (updates.length > 0) {
    updates.push(`updated_at = NOW()`);
    const result = await query(
      `UPDATE users
          SET ${updates.join(", ")}
        WHERE id = $1
        RETURNING id, username, email, role, is_active, totp_enabled, failed_login_attempts, locked_until`,
      params
    );
    if (result.rows.length === 0) {
      sendJson(res, 404, { ok: false, error: "User not found." });
      return;
    }
    updatedUser = result.rows[0];
  } else {
    const exists = await query(
      `SELECT id, username, email, role, is_active, totp_enabled, failed_login_attempts, locked_until FROM users WHERE id = $1`,
      [targetUserId]
    );
    if (exists.rows.length === 0) {
      sendJson(res, 404, { ok: false, error: "User not found." });
      return;
    }
    updatedUser = exists.rows[0];
  }

  let revokedCount = 0;
  if (shouldRevokeSessions) {
    revokedCount = await revokeAllUserSessions(targetUserId, { reason: "admin_action" });
    auditMeta.revokedCount = revokedCount;
  }

  await logSecurityEvent({
    eventType: "admin_user_updated",
    userId: targetUserId,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: auditMeta,
  });

  sendJson(res, 200, { ok: true, user: updatedUser, revokedSessions: revokedCount });
}

// GET /api/admin/audit-logs — recent security events (zero secrets/financial data)
export async function handleAdminAuditLogs(req, res) {
  const loaded = await requireAdmin(req, res);
  if (!loaded) return;

  const url = new URL(req.url || "/", "https://localhost");
  const limitRaw = Number(url.searchParams.get("limit") || 50);
  const limit = Number.isInteger(limitRaw) ? Math.min(200, Math.max(1, limitRaw)) : 50;

  const logsRes = await query(
    `SELECT l.id, l.event_type, l.outcome, l.ip_address, l.user_agent, l.metadata, l.created_at,
            u.username AS target_username,
            a.username AS actor_username
       FROM security_audit_logs l
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN users a ON a.id = l.actor_user_id
      ORDER BY l.created_at DESC
      LIMIT $1`,
    [limit]
  );

  sendJson(res, 200, { ok: true, logs: logsRes.rows });
}
