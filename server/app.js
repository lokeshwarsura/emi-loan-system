import { getConfig } from "./lib/config.js";
import {
  applySecurityHeaders,
  enforceHttpsIfProd,
  sendJson,
  validateOriginAndCors,
} from "./lib/http.js";
import {
  handleBootstrap,
  handleChangePassword,
  handleChangePin,
  handleGetSession,
  handleListSessions,
  handleLogin,
  handleLogout,
  handleRevokeAllSessions,
  handleRevokeSession,
  handleTotpDisable,
  handleTotpEnable,
  handleTotpSetup,
  handleVerifyPin,
  handleVerifyTotp,
} from "./handlers/auth.js";
import {
  handleAdminAuditLogs,
  handleAdminCreateUser,
  handleAdminListUsers,
  handleAdminUpdateUser,
} from "./handlers/admin.js";
import { handleCleanupCron } from "./handlers/cron.js";

const parsePathname = (req) => {
  const raw = String(req.url || "/");
  try {
    const u = new URL(raw, "https://localhost");
    return u.pathname.replace(/\/+$/, "") || "/";
  } catch {
    return "/";
  }
};

export default async function handleApiRequest(req, res) {
  const cfg = getConfig();
  applySecurityHeaders(res, { isProd: cfg.isProd });

  if (!enforceHttpsIfProd(req)) {
    sendJson(res, 403, { ok: false, error: "HTTPS is required." });
    return;
  }

  const originCheck = validateOriginAndCors(req, res);
  if (!originCheck.ok) {
    sendJson(res, originCheck.status, { ok: false, error: originCheck.error });
    return;
  }

  const method = String(req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const pathname = parsePathname(req);

  try {
    if (method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { ok: true, service: "loan-outstanding-statement-auth" });
      return;
    }

    // --- Authentication & Session Routes ---
    if (method === "POST" && pathname === "/api/auth/bootstrap") {
      await handleBootstrap(req, res);
      return;
    }
    if (method === "GET" && pathname === "/api/auth/session") {
      await handleGetSession(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/login") {
      await handleLogin(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/verify-pin") {
      await handleVerifyPin(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/verify-totp") {
      await handleVerifyTotp(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/logout") {
      await handleLogout(req, res, { eventType: "logout" });
      return;
    }
    if (method === "POST" && pathname === "/api/auth/lock") {
      await handleLogout(req, res, { eventType: "manual_lock" });
      return;
    }
    if (method === "POST" && pathname === "/api/auth/change-password") {
      await handleChangePassword(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/change-pin") {
      await handleChangePin(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/totp/setup") {
      await handleTotpSetup(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/totp/enable") {
      await handleTotpEnable(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/totp/disable") {
      await handleTotpDisable(req, res);
      return;
    }
    if (method === "GET" && pathname === "/api/auth/sessions") {
      await handleListSessions(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/auth/sessions/revoke-all") {
      await handleRevokeAllSessions(req, res);
      return;
    }
    const sessionMatch = pathname.match(/^\/api\/auth\/sessions\/([^/]+)$/);
    if (method === "DELETE" && sessionMatch) {
      await handleRevokeSession(req, res, sessionMatch[1]);
      return;
    }

    // --- Admin Account Management & Security Audit Logs ---
    if (method === "GET" && pathname === "/api/admin/users") {
      await handleAdminListUsers(req, res);
      return;
    }
    if (method === "POST" && pathname === "/api/admin/users") {
      await handleAdminCreateUser(req, res);
      return;
    }
    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (method === "PATCH" && adminUserMatch) {
      await handleAdminUpdateUser(req, res, adminUserMatch[1]);
      return;
    }
    if (method === "GET" && pathname === "/api/admin/audit-logs") {
      await handleAdminAuditLogs(req, res);
      return;
    }

    // --- Scheduled maintenance ---
    if (method === "GET" && pathname === "/api/cron/cleanup") {
      await handleCleanupCron(req, res);
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found." });
  } catch (err) {
    if (err?.statusCode === 400 || err?.statusCode === 413) {
      sendJson(res, err.statusCode, { ok: false, error: err.message });
      return;
    }
    if (err?.code === "DB_NOT_CONFIGURED" || err?.code === "ENCRYPTION_KEY_MISSING" || err?.code === "ENCRYPTION_KEY_INVALID") {
      sendJson(res, 503, { ok: false, error: "Authentication service is not fully configured." });
      return;
    }
    // Log strictly error class and code (never messages, URLs, credentials, or request payloads)
    console.error("[api_error]", {
      name: err?.name || "Error",
      code: err?.code || err?.sourceError?.cause?.code || "UNKNOWN",
      pathname,
    });
    sendJson(res, 500, { ok: false, error: "Internal server error." });
  }
}
