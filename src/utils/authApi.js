// Client-side API wrapper for server-enforced authentication.
// Never stores passwords, PINs, OTPs, or session tokens in localStorage/sessionStorage.

let cachedCsrfToken = "";

const readCookie = (name) => {
  if (typeof document === "undefined") return "";
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return "";
};

const getCsrfToken = () =>
  cachedCsrfToken || readCookie("__Host-los_csrf") || readCookie("los_csrf") || "";

export function setCsrfToken(token) {
  cachedCsrfToken = typeof token === "string" ? token : "";
}

async function apiRequest(path, { method = "GET", body } = {}) {
  const upperMethod = method.toUpperCase();
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (upperMethod !== "GET" && upperMethod !== "HEAD") {
    const csrf = getCsrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }

  let response;
  try {
    response = await fetch(path, {
      method: upperMethod,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    return {
      ok: false,
      status: 0,
      data: { error: "Unable to reach the authentication server. Please try again." },
    };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (typeof data?.csrfToken === "string") {
    setCsrfToken(data.csrfToken);
  }

  return { ok: response.ok, status: response.status, data };
}

export const fetchSession = () => apiRequest("/api/auth/session");

export const loginWithPassword = (identifier, password) =>
  apiRequest("/api/auth/login", { method: "POST", body: { identifier, password } });

export const verifyLoginPin = (pin) =>
  apiRequest("/api/auth/verify-pin", { method: "POST", body: { pin } });

export const verifyLoginTotp = (code) =>
  apiRequest("/api/auth/verify-totp", { method: "POST", body: { code } });

export const logoutSession = async () => {
  const res = await apiRequest("/api/auth/logout", { method: "POST" });
  setCsrfToken("");
  return res;
};

export const lockSession = async () => {
  const res = await apiRequest("/api/auth/lock", { method: "POST" });
  setCsrfToken("");
  return res;
};

export const changeAccountPassword = (payload) =>
  apiRequest("/api/auth/change-password", { method: "POST", body: payload });

export const changeAccountPin = (payload) =>
  apiRequest("/api/auth/change-pin", { method: "POST", body: payload });

export const startTotpSetup = (currentPassword) =>
  apiRequest("/api/auth/totp/setup", { method: "POST", body: { currentPassword } });

export const enableTotp = (code) =>
  apiRequest("/api/auth/totp/enable", { method: "POST", body: { code } });

export const disableTotp = (currentPassword, code) =>
  apiRequest("/api/auth/totp/disable", { method: "POST", body: { currentPassword, code } });

export const listActiveSessions = () => apiRequest("/api/auth/sessions");

export const revokeSessionById = (id) =>
  apiRequest(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });

export const revokeAllSessions = async () => {
  const res = await apiRequest("/api/auth/sessions/revoke-all", { method: "POST" });
  if (res.ok) setCsrfToken("");
  return res;
};

export const adminListUsers = () => apiRequest("/api/admin/users");

export const adminCreateUser = (payload) =>
  apiRequest("/api/admin/users", { method: "POST", body: payload });

export const adminUpdateUser = (id, payload) =>
  apiRequest(`/api/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body: payload });

export const adminFetchAuditLogs = (limit = 40) =>
  apiRequest(`/api/admin/audit-logs?limit=${encodeURIComponent(limit)}`);
