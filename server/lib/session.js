import crypto from "node:crypto";
import { getConfig } from "./config.js";
import { query } from "./db.js";
import { randomTokenHex, sha256Hex, timingSafeEqualStr } from "./crypto.js";
import {
  appendSetCookie,
  getClientIp,
  getUserAgent,
  parseCookies,
  serializeCookie,
} from "./http.js";

export function setSessionCookies(res, rawSessionToken, rawCsrfToken, maxAgeSeconds) {
  const cfg = getConfig();
  appendSetCookie(
    res,
    serializeCookie(cfg.sessionCookieName, rawSessionToken, {
      maxAgeSeconds,
      httpOnly: true,
      secure: cfg.secureCookies,
      sameSite: "Strict",
      path: "/",
    })
  );
  // CSRF token cookie is readable only by same-origin JS and paired with server-stored hash
  appendSetCookie(
    res,
    serializeCookie(cfg.csrfCookieName, rawCsrfToken, {
      maxAgeSeconds,
      httpOnly: false,
      secure: cfg.secureCookies,
      sameSite: "Strict",
      path: "/",
    })
  );
}

export function clearSessionCookies(res) {
  const cfg = getConfig();
  appendSetCookie(
    res,
    serializeCookie(cfg.sessionCookieName, "", {
      maxAgeSeconds: 0,
      httpOnly: true,
      secure: cfg.secureCookies,
      sameSite: "Strict",
      path: "/",
    })
  );
  appendSetCookie(
    res,
    serializeCookie(cfg.csrfCookieName, "", {
      maxAgeSeconds: 0,
      httpOnly: false,
      secure: cfg.secureCookies,
      sameSite: "Strict",
      path: "/",
    })
  );
}

export async function createSession({ userId, stage, req, res, nowMs = Date.now() }) {
  const cfg = getConfig();
  const id = crypto.randomUUID();
  const rawToken = randomTokenHex(32);
  const rawCsrf = randomTokenHex(24);
  const tokenHash = sha256Hex(rawToken);
  const csrfHash = sha256Hex(rawCsrf);

  const ttlMs = stage === "authenticated" ? cfg.sessionAbsoluteMs : cfg.preAuthTtlMs;
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ttlMs).toISOString();

  await query(
    `INSERT INTO sessions
       (id, token_hash, user_id, stage, csrf_token_hash, ip_address, user_agent, created_at, last_activity_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9)`,
    [
      id,
      tokenHash,
      userId,
      stage,
      csrfHash,
      getClientIp(req),
      getUserAgent(req),
      nowIso,
      expiresIso,
    ]
  );

  setSessionCookies(res, rawToken, rawCsrf, Math.floor(ttlMs / 1000));

  return {
    id,
    stage,
    csrfToken: rawCsrf,
    expiresAt: expiresIso,
  };
}

export async function rotateSession({ oldSessionId, userId, stage, req, res, nowMs = Date.now() }) {
  // Always revoke previous session ID/token on authentication stage upgrade (prevents session fixation)
  if (oldSessionId) {
    await revokeSessionById(oldSessionId, "rotated", nowMs);
  }
  return createSession({ userId, stage, req, res, nowMs });
}

export async function revokeSessionById(sessionId, reason = "logout", nowMs = Date.now()) {
  await query(
    `UPDATE sessions
        SET revoked_at = $2,
            revoked_reason = $3
      WHERE id = $1
        AND revoked_at IS NULL`,
    [sessionId, new Date(nowMs).toISOString(), String(reason).slice(0, 60)]
  );
}

export async function revokeAllUserSessions(
  userId,
  { exceptSessionId = null, reason = "revoked_all", nowMs = Date.now() } = {}
) {
  const nowIso = new Date(nowMs).toISOString();
  if (exceptSessionId) {
    const res = await query(
      `UPDATE sessions
          SET revoked_at = $3,
              revoked_reason = $4
        WHERE user_id = $1
          AND id <> $2
          AND revoked_at IS NULL`,
      [userId, exceptSessionId, nowIso, String(reason).slice(0, 60)]
    );
    return res.rowCount || 0;
  }
  const res = await query(
    `UPDATE sessions
        SET revoked_at = $2,
            revoked_reason = $3
      WHERE user_id = $1
        AND revoked_at IS NULL`,
    [userId, nowIso, String(reason).slice(0, 60)]
  );
  return res.rowCount || 0;
}

export function extractSessionToken(req) {
  const cfg = getConfig();
  const cookies = parseCookies(req.headers?.cookie || "");
  const token = cookies[cfg.sessionCookieName];
  return typeof token === "string" && /^[0-9a-f]{64}$/.test(token) ? token : "";
}

export async function loadValidatedSession(
  req,
  { requiredStage = "authenticated", touch = true, nowMs = Date.now() } = {}
) {
  const rawToken = extractSessionToken(req);
  if (!rawToken) return { ok: false, reason: "missing" };

  const tokenHash = sha256Hex(rawToken);
  const res = await query(
    `SELECT s.id, s.user_id, s.stage, s.csrf_token_hash, s.ip_address, s.user_agent,
            s.created_at, s.last_activity_at, s.expires_at, s.revoked_at,
            u.username, u.email, u.role, u.is_active, u.totp_enabled,
            u.password_changed_at, u.pin_changed_at, u.last_login_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [tokenHash]
  );

  if (res.rows.length === 0) return { ok: false, reason: "not_found" };

  const row = res.rows[0];
  if (row.revoked_at) return { ok: false, reason: "revoked" };
  if (!row.is_active) {
    await revokeSessionById(row.id, "user_disabled", nowMs);
    return { ok: false, reason: "user_disabled" };
  }

  const expiresMs = new Date(row.expires_at).getTime();
  if (expiresMs <= nowMs) {
    await revokeSessionById(row.id, "expired", nowMs);
    return { ok: false, reason: "expired" };
  }

  const cfg = getConfig();
  const lastActivityMs = new Date(row.last_activity_at).getTime();
  const idleLimitMs =
    row.stage === "authenticated" ? cfg.sessionIdleMs : cfg.preAuthTtlMs;
  if (nowMs - lastActivityMs > idleLimitMs) {
    await revokeSessionById(row.id, "idle_timeout", nowMs);
    return { ok: false, reason: "idle_timeout" };
  }

  const allowedStages = Array.isArray(requiredStage) ? requiredStage : [requiredStage];
  if (!allowedStages.includes(row.stage)) {
    return { ok: false, reason: "wrong_stage", stage: row.stage };
  }

  if (touch) {
    await query(
      `UPDATE sessions
          SET last_activity_at = $2
        WHERE id = $1`,
      [row.id, new Date(nowMs).toISOString()]
    );
  }

  return {
    ok: true,
    session: {
      id: row.id,
      userId: row.user_id,
      stage: row.stage,
      csrfTokenHash: row.csrf_token_hash,
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      createdAt: row.created_at,
      lastActivityAt: touch ? new Date(nowMs).toISOString() : row.last_activity_at,
      expiresAt: row.expires_at,
    },
    user: {
      id: row.user_id,
      username: row.username,
      email: row.email,
      role: row.role,
      totpEnabled: Boolean(row.totp_enabled),
      lastLoginAt: row.last_login_at,
      passwordChangedAt: row.password_changed_at,
      pinChangedAt: row.pin_changed_at,
    },
  };
}

export function verifyCsrfToken(req, session) {
  const headerToken = req.headers?.["x-csrf-token"];
  if (typeof headerToken !== "string" || !headerToken.trim()) return false;
  const candidateHash = sha256Hex(headerToken.trim());
  return timingSafeEqualStr(candidateHash, session.csrfTokenHash);
}
