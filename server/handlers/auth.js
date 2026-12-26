import crypto from "node:crypto";
import QRCode from "qrcode";
import { getConfig } from "../lib/config.js";
import { query, withTransaction } from "../lib/db.js";
import {
  buildOtpAuthUri,
  decryptField,
  encryptField,
  generateRecoveryCodes,
  generateTotpSecret,
  hashSecret,
  normalizeRecoveryCode,
  timingSafeEqualStr,
  verifyAgainstDummy,
  verifySecret,
  verifyTotpCode,
} from "../lib/crypto.js";
import { logSecurityEvent } from "../lib/audit.js";
import { getClientIp, parseCookies, readJsonBody, sendJson } from "../lib/http.js";
import {
  checkRateLimit,
  computeAccountLockoutMs,
  computeProgressiveDelayMs,
  makeRateBucket,
  recordRateFailure,
  resetRateLimit,
} from "../lib/rateLimit.js";
import {
  clearSessionCookies,
  createSession,
  loadValidatedSession,
  revokeAllUserSessions,
  revokeSessionById,
  rotateSession,
  verifyCsrfToken,
} from "../lib/session.js";
import {
  EMAIL_PATTERN,
  PIN_PATTERN,
  USERNAME_PATTERN,
  isUuid,
  normalizeEmail,
  normalizeUsername,
  validatePasswordStrength,
} from "../lib/validation.js";

const GENERIC_AUTH_ERROR = "Invalid credentials.";
const GENERIC_RATE_ERROR = "Too many failed attempts. Please try again later.";
const BOOTSTRAP_ADVISORY_LOCK_ID = 842019374;
const SENSITIVE_MAX_ATTEMPTS = 5;
const SENSITIVE_WINDOW_MS = 15 * 60 * 1000;
const SENSITIVE_BLOCK_MS = 15 * 60 * 1000;

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

const enforceSensitiveRateLimit = async (req, res, bucketKey, eventType, userId = null) => {
  const limit = await checkRateLimit(bucketKey);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    await logSecurityEvent({
      eventType,
      userId,
      outcome: "blocked",
      req,
      metadata: { reason: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
    });
    sendJson(res, 429, {
      ok: false,
      error: GENERIC_RATE_ERROR,
      retryAfterSeconds: limit.retryAfterSeconds,
    });
    return false;
  }
  return true;
};

const handleSensitiveFailure = async (req, res, bucketKey, eventType, userId, errorMessage, metadata = {}) => {
  const fail = await recordRateFailure(bucketKey, {
    maxAttempts: SENSITIVE_MAX_ATTEMPTS,
    windowMs: SENSITIVE_WINDOW_MS,
    blockMs: SENSITIVE_BLOCK_MS,
  });
  await sleep(computeProgressiveDelayMs(fail.attempts));
  await logSecurityEvent({
    eventType,
    userId,
    outcome: fail.blocked ? "blocked" : "failure",
    req,
    metadata: {
      ...metadata,
      ...(fail.blocked ? { retryAfterSeconds: fail.retryAfterSeconds } : {}),
    },
  });
  if (fail.blocked) {
    res.setHeader("Retry-After", String(fail.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: GENERIC_RATE_ERROR,
      retryAfterSeconds: fail.retryAfterSeconds,
    });
    return;
  }
  sendJson(res, 401, { ok: false, error: errorMessage });
};

const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  role: u.role,
  totpEnabled: Boolean(u.totpEnabled ?? u.totp_enabled),
  lastLoginAt: u.lastLoginAt ?? u.last_login_at ?? null,
  passwordChangedAt: u.passwordChangedAt ?? u.password_changed_at ?? null,
  pinChangedAt: u.pinChangedAt ?? u.pin_changed_at ?? null,
});

const publicSession = (s) => ({
  id: s.id,
  stage: s.stage,
  createdAt: s.createdAt ?? s.created_at,
  lastActivityAt: s.lastActivityAt ?? s.last_activity_at,
  expiresAt: s.expiresAt ?? s.expires_at,
  ipAddress: s.ipAddress ?? s.ip_address ?? null,
  userAgent: s.userAgent ?? s.user_agent ?? null,
});

const checkLocked = (lockedUntil, nowMs = Date.now()) => {
  if (!lockedUntil) return { locked: false, retryAfterSeconds: 0 };
  const lockedMs = new Date(lockedUntil).getTime();
  if (lockedMs > nowMs) {
    return { locked: true, retryAfterSeconds: Math.ceil((lockedMs - nowMs) / 1000) };
  }
  return { locked: false, retryAfterSeconds: 0 };
};

const verifyRecoveryCode = async (userId, candidateCode) => {
  const normalized = normalizeRecoveryCode(candidateCode);
  if (normalized.length < 8) return { ok: false, remaining: 0 };

  const res = await query(`SELECT totp_recovery_hashes FROM users WHERE id = $1`, [userId]);
  if (res.rows.length === 0) return { ok: false, remaining: 0 };
  const hashes = Array.isArray(res.rows[0].totp_recovery_hashes)
    ? res.rows[0].totp_recovery_hashes
    : [];

  let matchedIndex = -1;
  for (let i = 0; i < hashes.length; i++) {
    if (await verifySecret(hashes[i], normalized)) {
      matchedIndex = i;
      break;
    }
  }
  if (matchedIndex === -1) return { ok: false, remaining: hashes.length };

  const nextHashes = hashes.filter((_, idx) => idx !== matchedIndex);
  await query(
    `UPDATE users SET totp_recovery_hashes = $2::jsonb, updated_at = NOW() WHERE id = $1`,
    [userId, JSON.stringify(nextHashes)]
  );
  return { ok: true, remaining: nextHashes.length };
};

const requireAuthenticated = async (req, res, { requireCsrf = false } = {}) => {
  const loaded = await loadValidatedSession(req, { requiredStage: "authenticated" });
  if (!loaded.ok) {
    clearSessionCookies(res);
    sendJson(res, 401, { ok: false, error: "Authentication required." });
    return null;
  }
  if (requireCsrf && !verifyCsrfToken(req, loaded.session)) {
    await logSecurityEvent({
      eventType: "csrf_rejected",
      userId: loaded.user.id,
      outcome: "blocked",
      req,
      metadata: { stage: loaded.session.stage },
    });
    sendJson(res, 403, { ok: false, error: "Invalid or missing CSRF token." });
    return null;
  }
  return loaded;
};

// POST /api/auth/bootstrap — one-time creation of the very first admin account
export async function handleBootstrap(req, res) {
  const cfg = getConfig();
  const bootstrapBucket = makeRateBucket("ip:bootstrap", getClientIp(req));
  if (!(await enforceSensitiveRateLimit(req, res, bootstrapBucket, "bootstrap_rate_limited"))) {
    return;
  }

  const providedSecret = String(req.headers?.["x-admin-bootstrap-secret"] || "");
  if (
    !cfg.adminBootstrapSecret ||
    cfg.adminBootstrapSecret.length < 32 ||
    !timingSafeEqualStr(providedSecret, cfg.adminBootstrapSecret)
  ) {
    const fail = await recordRateFailure(bootstrapBucket, {
      maxAttempts: SENSITIVE_MAX_ATTEMPTS,
      windowMs: SENSITIVE_WINDOW_MS,
      blockMs: SENSITIVE_BLOCK_MS,
    });
    await sleep(computeProgressiveDelayMs(fail.attempts));
    await logSecurityEvent({
      eventType: "bootstrap_attempt",
      outcome: "blocked",
      req,
      metadata: {
        reason: fail.blocked ? "rate_limited" : "invalid_secret",
        ...(fail.blocked ? { retryAfterSeconds: fail.retryAfterSeconds } : {}),
      },
    });
    if (fail.blocked) {
      res.setHeader("Retry-After", String(fail.retryAfterSeconds));
      sendJson(res, 429, {
        ok: false,
        error: GENERIC_RATE_ERROR,
        retryAfterSeconds: fail.retryAfterSeconds,
      });
      return;
    }
    sendJson(res, 403, { ok: false, error: "Forbidden." });
    return;
  }

  const body = await readJsonBody(req);
  const username = normalizeUsername(body.username);
  const email = normalizeEmail(body.email);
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

  const result = await withTransaction(async (client) => {
    // Transaction-scoped advisory lock serializes concurrent bootstrap attempts
    // and releases automatically on COMMIT or ROLLBACK (no schema change required).
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [BOOTSTRAP_ADVISORY_LOCK_ID]);
    const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM users`);
    if ((countRes.rows[0]?.cnt ?? 0) > 0) {
      return { ok: false, status: 403, error: "Bootstrap is permanently disabled once an account exists." };
    }
    await client.query(
      `INSERT INTO users (id, username, email, role, password_hash, pin_hash)
       VALUES ($1, $2, $3, 'admin', $4, $5)`,
      [userId, username, email, passwordHash, pinHash]
    );
    return { ok: true };
  });

  if (!result.ok) {
    await logSecurityEvent({
      eventType: "bootstrap_attempt",
      outcome: "blocked",
      req,
      metadata: { reason: "already_initialized" },
    });
    sendJson(res, result.status, { ok: false, error: result.error });
    return;
  }

  await resetRateLimit(bootstrapBucket);
  await logSecurityEvent({
    eventType: "admin_bootstrapped",
    userId,
    actorUserId: userId,
    outcome: "success",
    req,
    metadata: { role: "admin", targetUsername: username },
  });
  sendJson(res, 201, { ok: true, user: { id: userId, username, email, role: "admin" } });
}

// GET /api/auth/session — returns current auth state (never cached, never exposes secrets)
export async function handleGetSession(req, res) {
  const cfg = getConfig();
  const loaded = await loadValidatedSession(req, {
    requiredStage: ["authenticated", "pin_pending", "totp_pending"],
    touch: true,
  });
  if (!loaded.ok) {
    if (loaded.reason !== "missing") clearSessionCookies(res);
    sendJson(res, 401, { ok: false, authenticated: false, stage: null });
    return;
  }

  const cookies = parseCookies(req.headers?.cookie || "");
  const csrfToken = cookies[cfg.csrfCookieName] || "";

  if (loaded.session.stage !== "authenticated") {
    // Do NOT leak user identity/email/role before all MFA factors pass
    sendJson(res, 200, {
      ok: true,
      authenticated: false,
      stage: loaded.session.stage,
      csrfToken,
    });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    authenticated: true,
    stage: "authenticated",
    user: publicUser(loaded.user),
    session: publicSession(loaded.session),
    csrfToken,
  });
}

// POST /api/auth/login — Step 1: Username/Email + Password
export async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const identifier = String(body.identifier ?? body.username ?? body.email ?? "")
    .trim()
    .toLowerCase();
  const password = String(body.password ?? "");

  if (!identifier || !password || identifier.length > 120 || password.length > 128) {
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  const ip = getClientIp(req);
  const ipBucket = makeRateBucket("ip:login", ip);
  const acctBucket = makeRateBucket("acct:login", identifier);

  const [ipLimit, acctLimit] = await Promise.all([
    checkRateLimit(ipBucket),
    checkRateLimit(acctBucket),
  ]);
  if (!ipLimit.allowed || !acctLimit.allowed) {
    const retryAfter = Math.max(ipLimit.retryAfterSeconds, acctLimit.retryAfterSeconds);
    res.setHeader("Retry-After", String(retryAfter));
    await logSecurityEvent({
      eventType: "login_rate_limited",
      outcome: "blocked",
      req,
      metadata: { stage: "password", retryAfterSeconds: retryAfter },
    });
    sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: retryAfter });
    return;
  }

  const userRes = await query(
    `SELECT id, username, email, role, password_hash, is_active,
            failed_login_attempts, locked_until, totp_enabled
       FROM users
      WHERE username = $1 OR email = $1
      LIMIT 1`,
    [identifier]
  );

  if (userRes.rows.length === 0) {
    await verifyAgainstDummy(password);
    const fail = await recordRateFailure(ipBucket, { maxAttempts: 20, blockMs: 15 * 60 * 1000 });
    await recordRateFailure(acctBucket, { maxAttempts: 10, blockMs: 5 * 60 * 1000 });
    await sleep(computeProgressiveDelayMs(fail.attempts));
    await logSecurityEvent({
      eventType: "login_failed",
      outcome: "failure",
      req,
      metadata: { stage: "password", reason: "invalid_credentials" },
    });
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  const user = userRes.rows[0];
  const lock = checkLocked(user.locked_until);
  if (lock.locked) {
    res.setHeader("Retry-After", String(lock.retryAfterSeconds));
    await logSecurityEvent({
      eventType: "login_blocked_locked",
      userId: user.id,
      outcome: "blocked",
      req,
      metadata: { stage: "password", retryAfterSeconds: lock.retryAfterSeconds },
    });
    sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: lock.retryAfterSeconds });
    return;
  }

  if (!user.is_active) {
    await verifyAgainstDummy(password);
    await logSecurityEvent({
      eventType: "login_failed",
      userId: user.id,
      outcome: "blocked",
      req,
      metadata: { stage: "password", reason: "account_disabled" },
    });
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  const validPassword = await verifySecret(user.password_hash, password);
  if (!validPassword) {
    const nextFailed = (Number(user.failed_login_attempts) || 0) + 1;
    const lockoutMs = computeAccountLockoutMs(nextFailed);
    const lockedUntil = lockoutMs > 0 ? new Date(Date.now() + lockoutMs).toISOString() : null;

    await query(
      `UPDATE users
          SET failed_login_attempts = $2,
              locked_until = $3,
              updated_at = NOW()
        WHERE id = $1`,
      [user.id, nextFailed, lockedUntil]
    );
    await recordRateFailure(ipBucket, { maxAttempts: 20, blockMs: 15 * 60 * 1000 });
    await recordRateFailure(acctBucket, { maxAttempts: 10, blockMs: 5 * 60 * 1000 });
    await sleep(computeProgressiveDelayMs(nextFailed));

    await logSecurityEvent({
      eventType: lockoutMs > 0 ? "account_locked_temp" : "login_failed",
      userId: user.id,
      outcome: lockoutMs > 0 ? "blocked" : "failure",
      req,
      metadata: {
        stage: "password",
        reason: "invalid_credentials",
        ...(lockoutMs > 0 ? { lockoutSeconds: Math.ceil(lockoutMs / 1000) } : {}),
      },
    });

    if (lockoutMs > 0) {
      const retryAfter = Math.ceil(lockoutMs / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: retryAfter });
      return;
    }
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  // Revoke any stale cookie session before issuing a fresh pre-auth session
  const existing = await loadValidatedSession(req, {
    requiredStage: ["authenticated", "pin_pending", "totp_pending"],
    touch: false,
  });
  if (existing.ok) {
    await revokeSessionById(existing.session.id, "new_login");
  }

  await resetRateLimit(acctBucket);
  const preSession = await createSession({
    userId: user.id,
    stage: "pin_pending",
    req,
    res,
  });

  await logSecurityEvent({
    eventType: "login_password_verified",
    userId: user.id,
    outcome: "info",
    req,
    metadata: { stage: "pin_pending" },
  });

  sendJson(res, 200, {
    ok: true,
    nextStep: "pin",
    stage: "pin_pending",
    csrfToken: preSession.csrfToken,
  });
}

// POST /api/auth/verify-pin — Step 2: 4-digit PIN (server-side Argon2id)
export async function handleVerifyPin(req, res) {
  const loaded = await loadValidatedSession(req, { requiredStage: "pin_pending" });
  if (!loaded.ok) {
    clearSessionCookies(res);
    sendJson(res, 401, { ok: false, error: "Session expired. Please sign in again." });
    return;
  }
  if (!verifyCsrfToken(req, loaded.session)) {
    sendJson(res, 403, { ok: false, error: "Invalid or missing CSRF token." });
    return;
  }

  const body = await readJsonBody(req);
  const pin = String(body.pin ?? "");
  const ipBucket = makeRateBucket("ip:pin", getClientIp(req));
  const pinLimit = await checkRateLimit(ipBucket);
  if (!pinLimit.allowed) {
    res.setHeader("Retry-After", String(pinLimit.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: pinLimit.retryAfterSeconds });
    return;
  }

  const userRes = await query(
    `SELECT id, username, email, role, pin_hash, totp_enabled, failed_login_attempts, locked_until,
            password_changed_at, pin_changed_at, last_login_at
       FROM users
      WHERE id = $1`,
    [loaded.user.id]
  );
  if (userRes.rows.length === 0) {
    await revokeSessionById(loaded.session.id, "user_missing");
    clearSessionCookies(res);
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  const user = userRes.rows[0];
  const lock = checkLocked(user.locked_until);
  if (lock.locked) {
    await revokeSessionById(loaded.session.id, "account_locked");
    clearSessionCookies(res);
    res.setHeader("Retry-After", String(lock.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: lock.retryAfterSeconds });
    return;
  }

  const validPin = PIN_PATTERN.test(pin) && (await verifySecret(user.pin_hash, pin));
  if (!validPin) {
    const nextFailed = (Number(user.failed_login_attempts) || 0) + 1;
    const lockoutMs = computeAccountLockoutMs(nextFailed);
    const lockedUntil = lockoutMs > 0 ? new Date(Date.now() + lockoutMs).toISOString() : null;

    await query(
      `UPDATE users
          SET failed_login_attempts = $2,
              locked_until = $3,
              updated_at = NOW()
        WHERE id = $1`,
      [user.id, nextFailed, lockedUntil]
    );
    await recordRateFailure(ipBucket, { maxAttempts: 15, blockMs: 15 * 60 * 1000 });
    await sleep(computeProgressiveDelayMs(nextFailed));

    await logSecurityEvent({
      eventType: lockoutMs > 0 ? "account_locked_temp" : "pin_verify_failed",
      userId: user.id,
      outcome: lockoutMs > 0 ? "blocked" : "failure",
      req,
      metadata: {
        stage: "pin_pending",
        ...(lockoutMs > 0 ? { lockoutSeconds: Math.ceil(lockoutMs / 1000) } : {}),
      },
    });

    if (lockoutMs > 0) {
      // Force restarting authentication from Step 1
      await revokeSessionById(loaded.session.id, "pin_lockout");
      clearSessionCookies(res);
      const retryAfter = Math.ceil(lockoutMs / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: retryAfter });
      return;
    }

    sendJson(res, 401, { ok: false, error: "Incorrect PIN. Please try again." });
    return;
  }

  await resetRateLimit(ipBucket);

  if (user.totp_enabled) {
    const totpSession = await rotateSession({
      oldSessionId: loaded.session.id,
      userId: user.id,
      stage: "totp_pending",
      req,
      res,
    });
    await logSecurityEvent({
      eventType: "login_pin_verified",
      userId: user.id,
      outcome: "info",
      req,
      metadata: { stage: "totp_pending" },
    });
    sendJson(res, 200, {
      ok: true,
      nextStep: "totp",
      stage: "totp_pending",
      csrfToken: totpSession.csrfToken,
    });
    return;
  }

  // Fully authenticated — rotate session token and reset failure counters
  await query(
    `UPDATE users
        SET failed_login_attempts = 0,
            locked_until = NULL,
            last_login_at = NOW(),
            updated_at = NOW()
      WHERE id = $1`,
    [user.id]
  );
  const authSession = await rotateSession({
    oldSessionId: loaded.session.id,
    userId: user.id,
    stage: "authenticated",
    req,
    res,
  });

  await logSecurityEvent({
    eventType: "login_success",
    userId: user.id,
    outcome: "success",
    req,
    metadata: { stage: "authenticated", method: "password+pin" },
  });

  sendJson(res, 200, {
    ok: true,
    nextStep: "done",
    authenticated: true,
    stage: "authenticated",
    user: publicUser({ ...user, last_login_at: new Date().toISOString() }),
    session: publicSession({
      id: authSession.id,
      stage: authSession.stage,
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      expiresAt: authSession.expiresAt,
      ipAddress: getClientIp(req),
      userAgent: req.headers?.["user-agent"] || "unknown",
    }),
    csrfToken: authSession.csrfToken,
  });
}

// POST /api/auth/verify-totp — Step 3: Optional 6-digit TOTP or single-use recovery code
export async function handleVerifyTotp(req, res) {
  const loaded = await loadValidatedSession(req, { requiredStage: "totp_pending" });
  if (!loaded.ok) {
    clearSessionCookies(res);
    sendJson(res, 401, { ok: false, error: "Session expired. Please sign in again." });
    return;
  }
  if (!verifyCsrfToken(req, loaded.session)) {
    sendJson(res, 403, { ok: false, error: "Invalid or missing CSRF token." });
    return;
  }

  const body = await readJsonBody(req);
  const code = String(body.code ?? "").trim();
  const ipBucket = makeRateBucket("ip:totp", getClientIp(req));
  const limit = await checkRateLimit(ipBucket);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: limit.retryAfterSeconds });
    return;
  }

  const userRes = await query(
    `SELECT id, username, email, role, totp_enabled, totp_secret_encrypted,
            failed_login_attempts, locked_until, password_changed_at, pin_changed_at, last_login_at
       FROM users
      WHERE id = $1`,
    [loaded.user.id]
  );
  if (userRes.rows.length === 0 || !userRes.rows[0].totp_enabled) {
    await revokeSessionById(loaded.session.id, "totp_invalid_state");
    clearSessionCookies(res);
    sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    return;
  }

  const user = userRes.rows[0];
  let matched = false;
  let recoveryCodeUsed = false;
  let remainingRecoveryCodes = null;

  if (/^\d{6}$/.test(code) && user.totp_secret_encrypted) {
    const secret = decryptField(user.totp_secret_encrypted);
    matched = verifyTotpCode(secret, code);
  } else if (code.length >= 8) {
    const rec = await verifyRecoveryCode(user.id, code);
    if (rec.ok) {
      matched = true;
      recoveryCodeUsed = true;
      remainingRecoveryCodes = rec.remaining;
    }
  }

  if (!matched) {
    const nextFailed = (Number(user.failed_login_attempts) || 0) + 1;
    const lockoutMs = computeAccountLockoutMs(nextFailed);
    const lockedUntil = lockoutMs > 0 ? new Date(Date.now() + lockoutMs).toISOString() : null;
    await query(
      `UPDATE users SET failed_login_attempts = $2, locked_until = $3, updated_at = NOW() WHERE id = $1`,
      [user.id, nextFailed, lockedUntil]
    );
    await recordRateFailure(ipBucket, { maxAttempts: 10, blockMs: 15 * 60 * 1000 });
    await sleep(computeProgressiveDelayMs(nextFailed));
    await logSecurityEvent({
      eventType: lockoutMs > 0 ? "account_locked_temp" : "totp_verify_failed",
      userId: user.id,
      outcome: lockoutMs > 0 ? "blocked" : "failure",
      req,
      metadata: { stage: "totp_pending" },
    });
    if (lockoutMs > 0) {
      await revokeSessionById(loaded.session.id, "totp_lockout");
      clearSessionCookies(res);
      const retryAfter = Math.ceil(lockoutMs / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      sendJson(res, 429, { ok: false, error: GENERIC_RATE_ERROR, retryAfterSeconds: retryAfter });
      return;
    }
    sendJson(res, 401, { ok: false, error: "Invalid verification code." });
    return;
  }

  await resetRateLimit(ipBucket);
  await query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [user.id]
  );

  const authSession = await rotateSession({
    oldSessionId: loaded.session.id,
    userId: user.id,
    stage: "authenticated",
    req,
    res,
  });

  await logSecurityEvent({
    eventType: "login_success",
    userId: user.id,
    outcome: "success",
    req,
    metadata: {
      stage: "authenticated",
      method: recoveryCodeUsed ? "password+pin+recovery" : "password+pin+totp",
      recoveryCodeUsed,
      ...(remainingRecoveryCodes !== null ? { remainingRecoveryCodes } : {}),
    },
  });

  sendJson(res, 200, {
    ok: true,
    nextStep: "done",
    authenticated: true,
    stage: "authenticated",
    user: publicUser({ ...user, last_login_at: new Date().toISOString() }),
    session: publicSession({
      id: authSession.id,
      stage: authSession.stage,
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      expiresAt: authSession.expiresAt,
      ipAddress: getClientIp(req),
      userAgent: req.headers?.["user-agent"] || "unknown",
    }),
    csrfToken: authSession.csrfToken,
    ...(recoveryCodeUsed ? { remainingRecoveryCodes } : {}),
  });
}

// POST /api/auth/logout & POST /api/auth/lock
export async function handleLogout(req, res, { eventType = "logout" } = {}) {
  const loaded = await loadValidatedSession(req, {
    requiredStage: ["authenticated", "pin_pending", "totp_pending"],
    touch: false,
  });
  if (loaded.ok) {
    if (!verifyCsrfToken(req, loaded.session)) {
      sendJson(res, 403, { ok: false, error: "Invalid or missing CSRF token." });
      return;
    }
    await revokeSessionById(loaded.session.id, eventType);
    await logSecurityEvent({
      eventType,
      userId: loaded.user.id,
      outcome: "success",
      req,
      metadata: { stage: loaded.session.stage },
    });
  }
  clearSessionCookies(res);
  sendJson(res, 200, { ok: true, authenticated: false });
}

// POST /api/auth/change-password — requires re-auth; revokes all sessions
export async function handleChangePassword(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const rateBucket = makeRateBucket("user:change_password", loaded.user.id);
  if (!(await enforceSensitiveRateLimit(req, res, rateBucket, "password_change_rate_limited", loaded.user.id))) {
    return;
  }

  const body = await readJsonBody(req);
  const currentPassword = String(body.currentPassword ?? "");
  const newPassword = String(body.newPassword ?? "");
  const confirmPassword = String(body.confirmPassword ?? "");

  if (newPassword !== confirmPassword) {
    sendJson(res, 400, { ok: false, error: "New password and confirmation do not match." });
    return;
  }
  const pwCheck = validatePasswordStrength(newPassword);
  if (!pwCheck.ok) {
    sendJson(res, 400, { ok: false, error: pwCheck.error });
    return;
  }

  const userRes = await query(`SELECT password_hash FROM users WHERE id = $1`, [loaded.user.id]);
  if (userRes.rows.length === 0) {
    sendJson(res, 401, { ok: false, error: "Authentication required." });
    return;
  }
  const currentValid = await verifySecret(userRes.rows[0].password_hash, currentPassword);
  if (!currentValid) {
    await handleSensitiveFailure(
      req,
      res,
      rateBucket,
      "password_change_failed",
      loaded.user.id,
      "Current password is incorrect.",
      { reason: "invalid_current_password" }
    );
    return;
  }

  if (currentPassword === newPassword || (await verifySecret(userRes.rows[0].password_hash, newPassword))) {
    sendJson(res, 400, { ok: false, error: "New password must be different from the current password." });
    return;
  }

  await resetRateLimit(rateBucket);
  const nextHash = await hashSecret(newPassword);
  await query(
    `UPDATE users SET password_hash = $2, password_changed_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [loaded.user.id, nextHash]
  );

  // Security policy: invalidate ALL sessions upon credential change
  const revokedCount = await revokeAllUserSessions(loaded.user.id, { reason: "password_changed" });
  clearSessionCookies(res);
  await logSecurityEvent({
    eventType: "password_changed",
    userId: loaded.user.id,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { revokedCount },
  });

  sendJson(res, 200, { ok: true, requireReauth: true, message: "Password changed. Please sign in again." });
}

// POST /api/auth/change-pin — requires password + current PIN re-auth; revokes all sessions
export async function handleChangePin(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const rateBucket = makeRateBucket("user:change_pin", loaded.user.id);
  if (!(await enforceSensitiveRateLimit(req, res, rateBucket, "pin_change_rate_limited", loaded.user.id))) {
    return;
  }

  const body = await readJsonBody(req);
  const currentPassword = String(body.currentPassword ?? "");
  const currentPin = String(body.currentPin ?? "");
  const newPin = String(body.newPin ?? "");
  const confirmPin = String(body.confirmPin ?? "");

  if (!PIN_PATTERN.test(currentPin)) {
    sendJson(res, 400, { ok: false, error: "Current PIN must be exactly 4 numeric digits." });
    return;
  }
  if (!PIN_PATTERN.test(newPin)) {
    sendJson(res, 400, { ok: false, error: "New PIN must be exactly 4 numeric digits." });
    return;
  }
  if (newPin !== confirmPin) {
    sendJson(res, 400, { ok: false, error: "New PIN and Confirm New PIN do not match." });
    return;
  }

  const userRes = await query(`SELECT password_hash, pin_hash FROM users WHERE id = $1`, [loaded.user.id]);
  if (userRes.rows.length === 0) {
    sendJson(res, 401, { ok: false, error: "Authentication required." });
    return;
  }

  const pwOk = await verifySecret(userRes.rows[0].password_hash, currentPassword);
  const pinOk = await verifySecret(userRes.rows[0].pin_hash, currentPin);
  if (!pwOk || !pinOk) {
    await handleSensitiveFailure(
      req,
      res,
      rateBucket,
      "pin_change_failed",
      loaded.user.id,
      "Current password or current PIN is incorrect.",
      { reason: "reauth_failed" }
    );
    return;
  }

  if (newPin === currentPin || (await verifySecret(userRes.rows[0].pin_hash, newPin))) {
    sendJson(res, 400, { ok: false, error: "New PIN must be different from the current PIN." });
    return;
  }

  await resetRateLimit(rateBucket);
  const nextPinHash = await hashSecret(newPin);
  await query(
    `UPDATE users SET pin_hash = $2, pin_changed_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [loaded.user.id, nextPinHash]
  );

  const revokedCount = await revokeAllUserSessions(loaded.user.id, { reason: "pin_changed" });
  clearSessionCookies(res);
  await logSecurityEvent({
    eventType: "pin_changed",
    userId: loaded.user.id,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { revokedCount },
  });

  sendJson(res, 200, { ok: true, requireReauth: true, message: "PIN changed. Please sign in again." });
}

// POST /api/auth/totp/setup — generates encrypted pending secret + server-side QR PNG
export async function handleTotpSetup(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const rateBucket = makeRateBucket("user:totp_setup", loaded.user.id);
  if (!(await enforceSensitiveRateLimit(req, res, rateBucket, "totp_setup_rate_limited", loaded.user.id))) {
    return;
  }

  const body = await readJsonBody(req);
  const currentPassword = String(body.currentPassword ?? "");
  const userRes = await query(`SELECT password_hash, username FROM users WHERE id = $1`, [loaded.user.id]);
  if (userRes.rows.length === 0 || !(await verifySecret(userRes.rows[0].password_hash, currentPassword))) {
    await handleSensitiveFailure(
      req,
      res,
      rateBucket,
      "totp_setup_failed",
      loaded.user.id,
      "Current password is incorrect.",
      { reason: "invalid_current_password" }
    );
    return;
  }

  await resetRateLimit(rateBucket);
  const secret = generateTotpSecret();
  const encrypted = encryptField(secret);
  await query(
    `UPDATE users SET totp_pending_secret_encrypted = $2, updated_at = NOW() WHERE id = $1`,
    [loaded.user.id, encrypted]
  );

  const otpauthUri = buildOtpAuthUri({
    secret,
    accountName: userRes.rows[0].username,
    issuer: "Loan Outstanding Statement",
  });
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });

  await logSecurityEvent({
    eventType: "totp_setup_started",
    userId: loaded.user.id,
    outcome: "info",
    req,
  });

  sendJson(res, 200, { ok: true, secret, qrDataUrl });
}

// POST /api/auth/totp/enable — verifies 6-digit TOTP and activates 2FA
export async function handleTotpEnable(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const rateBucket = makeRateBucket("user:totp_enable", loaded.user.id);
  if (!(await enforceSensitiveRateLimit(req, res, rateBucket, "totp_enable_rate_limited", loaded.user.id))) {
    return;
  }

  const body = await readJsonBody(req);
  const code = String(body.code ?? "").trim();

  const userRes = await query(
    `SELECT totp_pending_secret_encrypted FROM users WHERE id = $1`,
    [loaded.user.id]
  );
  const pendingEnc = userRes.rows[0]?.totp_pending_secret_encrypted;
  if (!pendingEnc) {
    sendJson(res, 400, { ok: false, error: "Start two-factor setup before verifying a code." });
    return;
  }

  const secret = decryptField(pendingEnc);
  if (!verifyTotpCode(secret, code)) {
    const fail = await recordRateFailure(rateBucket, {
      maxAttempts: SENSITIVE_MAX_ATTEMPTS,
      windowMs: SENSITIVE_WINDOW_MS,
      blockMs: SENSITIVE_BLOCK_MS,
    });
    await sleep(computeProgressiveDelayMs(fail.attempts));
    await logSecurityEvent({
      eventType: "totp_enable_failed",
      userId: loaded.user.id,
      outcome: fail.blocked ? "blocked" : "failure",
      req,
      metadata: fail.blocked ? { retryAfterSeconds: fail.retryAfterSeconds } : {},
    });
    if (fail.blocked) {
      res.setHeader("Retry-After", String(fail.retryAfterSeconds));
      sendJson(res, 429, {
        ok: false,
        error: GENERIC_RATE_ERROR,
        retryAfterSeconds: fail.retryAfterSeconds,
      });
      return;
    }
    sendJson(res, 400, { ok: false, error: "Invalid 6-digit authenticator code." });
    return;
  }

  await resetRateLimit(rateBucket);
  const recoveryCodes = generateRecoveryCodes(8);
  const recoveryHashes = await Promise.all(
    recoveryCodes.map((c) => hashSecret(normalizeRecoveryCode(c)))
  );

  await query(
    `UPDATE users
        SET totp_enabled = TRUE,
            totp_secret_encrypted = totp_pending_secret_encrypted,
            totp_pending_secret_encrypted = NULL,
            totp_recovery_hashes = $2::jsonb,
            updated_at = NOW()
      WHERE id = $1`,
    [loaded.user.id, JSON.stringify(recoveryHashes)]
  );

  const revokedCount = await revokeAllUserSessions(loaded.user.id, {
    exceptSessionId: loaded.session.id,
    reason: "totp_enabled",
  });

  await logSecurityEvent({
    eventType: "totp_enabled",
    userId: loaded.user.id,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { revokedCount },
  });

  sendJson(res, 200, { ok: true, totpEnabled: true, recoveryCodes });
}

// POST /api/auth/totp/disable — requires password + TOTP/recovery code
export async function handleTotpDisable(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const rateBucket = makeRateBucket("user:totp_disable", loaded.user.id);
  if (!(await enforceSensitiveRateLimit(req, res, rateBucket, "totp_disable_rate_limited", loaded.user.id))) {
    return;
  }

  const body = await readJsonBody(req);
  const currentPassword = String(body.currentPassword ?? "");
  const code = String(body.code ?? "").trim();

  const userRes = await query(
    `SELECT password_hash, totp_enabled, totp_secret_encrypted FROM users WHERE id = $1`,
    [loaded.user.id]
  );
  if (userRes.rows.length === 0) {
    sendJson(res, 401, { ok: false, error: "Authentication required." });
    return;
  }
  const user = userRes.rows[0];
  if (!(await verifySecret(user.password_hash, currentPassword))) {
    await handleSensitiveFailure(
      req,
      res,
      rateBucket,
      "totp_disable_failed",
      loaded.user.id,
      "Current password is incorrect.",
      { reason: "invalid_current_password" }
    );
    return;
  }
  if (!user.totp_enabled) {
    sendJson(res, 400, { ok: false, error: "Two-factor authentication is not enabled." });
    return;
  }

  let codeOk = false;
  if (/^\d{6}$/.test(code) && user.totp_secret_encrypted) {
    codeOk = verifyTotpCode(decryptField(user.totp_secret_encrypted), code);
  } else if (code.length >= 8) {
    const rec = await verifyRecoveryCode(loaded.user.id, code);
    codeOk = rec.ok;
  }
  if (!codeOk) {
    await handleSensitiveFailure(
      req,
      res,
      rateBucket,
      "totp_disable_failed",
      loaded.user.id,
      "Invalid authenticator or recovery code.",
      { reason: "invalid_totp_or_recovery" }
    );
    return;
  }

  await resetRateLimit(rateBucket);
  await query(
    `UPDATE users
        SET totp_enabled = FALSE,
            totp_secret_encrypted = NULL,
            totp_pending_secret_encrypted = NULL,
            totp_recovery_hashes = '[]'::jsonb,
            updated_at = NOW()
      WHERE id = $1`,
    [loaded.user.id]
  );
  const revokedCount = await revokeAllUserSessions(loaded.user.id, {
    exceptSessionId: loaded.session.id,
    reason: "totp_disabled",
  });

  await logSecurityEvent({
    eventType: "totp_disabled",
    userId: loaded.user.id,
    actorUserId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { revokedCount },
  });

  sendJson(res, 200, { ok: true, totpEnabled: false });
}

// GET /api/auth/sessions — lists current user's active sessions
export async function handleListSessions(req, res) {
  const loaded = await requireAuthenticated(req, res);
  if (!loaded) return;

  const listRes = await query(
    `SELECT id, stage, ip_address, user_agent, created_at, last_activity_at, expires_at
       FROM sessions
      WHERE user_id = $1
        AND revoked_at IS NULL
        AND expires_at > NOW()
      ORDER BY last_activity_at DESC`,
    [loaded.user.id]
  );

  sendJson(res, 200, {
    ok: true,
    sessions: listRes.rows.map((s) => ({
      ...publicSession(s),
      isCurrent: s.id === loaded.session.id,
    })),
  });
}

// DELETE /api/auth/sessions/:id — revokes a specific session belonging to current user
export async function handleRevokeSession(req, res, sessionId) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;
  if (!isUuid(sessionId)) {
    sendJson(res, 400, { ok: false, error: "Invalid session identifier." });
    return;
  }

  const result = await query(
    `UPDATE sessions
        SET revoked_at = NOW(), revoked_reason = 'user_revoked'
      WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sessionId, loaded.user.id]
  );
  if ((result.rowCount || 0) === 0) {
    sendJson(res, 404, { ok: false, error: "Active session not found." });
    return;
  }

  const revokedCurrent = sessionId === loaded.session.id;
  if (revokedCurrent) clearSessionCookies(res);

  await logSecurityEvent({
    eventType: "session_revoked",
    userId: loaded.user.id,
    outcome: "success",
    req,
  });
  sendJson(res, 200, { ok: true, revokedCurrent });
}

// POST /api/auth/sessions/revoke-all — logs out from all active sessions
export async function handleRevokeAllSessions(req, res) {
  const loaded = await requireAuthenticated(req, res, { requireCsrf: true });
  if (!loaded) return;

  const revokedCount = await revokeAllUserSessions(loaded.user.id, { reason: "user_logout_all" });
  clearSessionCookies(res);
  await logSecurityEvent({
    eventType: "logout_all_sessions",
    userId: loaded.user.id,
    outcome: "success",
    req,
    metadata: { revokedCount },
  });
  sendJson(res, 200, { ok: true, authenticated: false, revokedCount });
}

export { requireAuthenticated };
