import { getConfig } from "./config.js";

const MAX_BODY_BYTES = 32 * 1024; // 32 KB strict cap for auth/admin JSON payloads
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function applySecurityHeaders(res, { isProd = true } = {}) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  if (isProd) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function parseCookies(cookieHeader) {
  const result = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== "string") return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function serializeCookie(
  name,
  value,
  { maxAgeSeconds, httpOnly = true, secure = true, sameSite = "Strict", path = "/" } = {}
) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`);
  }
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, cookieStr]);
  } else {
    res.setHeader("Set-Cookie", [String(existing), cookieStr]);
  }
}

export function getClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || "unknown").slice(0, 64);
}

export function getUserAgent(req) {
  return String(req.headers?.["user-agent"] || "unknown").slice(0, 240);
}

export function isHttpsRequest(req) {
  const proto = req.headers?.["x-forwarded-proto"];
  if (typeof proto === "string") {
    return proto.split(",")[0].trim().toLowerCase() === "https";
  }
  return Boolean(req.socket?.encrypted);
}

export function enforceHttpsIfProd(req) {
  const cfg = getConfig();
  if (!cfg.isProd) return true;
  if (process.env.ALLOW_INSECURE_LOCAL_COOKIES === "true") return true;
  return isHttpsRequest(req);
}

export function getRequestOrigin(req) {
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin.trim()) {
    try {
      return new URL(origin.trim()).origin;
    } catch {
      return null;
    }
  }
  return undefined;
}

export function getExpectedOrigins(req) {
  const cfg = getConfig();
  const allowed = new Set(cfg.allowedOrigins);
  // Allow exact same-host origin when APP_ORIGIN matches or on local dev
  if (allowed.size === 0 && !cfg.isProd) {
    const host = req.headers?.host;
    if (host) {
      const proto = isHttpsRequest(req) ? "https" : "http";
      allowed.add(`${proto}://${host}`);
    }
  }
  return allowed;
}

export function validateOriginAndCors(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  const origin = getRequestOrigin(req);
  const allowed = getExpectedOrigins(req);
  const cfg = getConfig();

  if (origin === null) {
    return { ok: false, status: 403, error: "Invalid Origin header." };
  }

  if (origin) {
    if (!allowed.has(origin)) {
      return { ok: false, status: 403, error: "Origin is not permitted." };
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token, X-Admin-Bootstrap-Secret");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  } else if (STATE_CHANGING_METHODS.has(method) && cfg.isProd) {
    // Reject state-changing browser calls missing Origin in production unless Referer matches
    const referer = req.headers?.referer;
    if (typeof referer === "string" && referer.trim()) {
      try {
        const refOrigin = new URL(referer).origin;
        if (allowed.has(refOrigin)) return { ok: true };
      } catch {
        // fall through to 403
      }
    }
    // Bootstrap CLI requests authenticate with X-Admin-Bootstrap-Secret instead of cookies
    if (!req.headers?.["x-admin-bootstrap-secret"]) {
      return { ok: false, status: 403, error: "Missing Origin header." };
    }
  }

  return { ok: true };
}

export async function readJsonBody(req) {
  // Vercel Node functions may pre-parse JSON into req.body
  const invalidBody = () => {
    const err = new Error("Invalid JSON request body.");
    err.statusCode = 400;
    return err;
  };
  // Handlers read properties off the body, so only a JSON object is acceptable
  const parseBody = (raw) => {
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      throw invalidBody();
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidBody();
    return value;
  };

  // Vercel's req.body getter throws on malformed JSON
  let preParsed;
  try {
    preParsed = req.body;
  } catch {
    throw invalidBody();
  }

  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === "object" && !Buffer.isBuffer(preParsed)) {
      if (Array.isArray(preParsed)) throw invalidBody();
      return preParsed;
    }
    if (typeof preParsed === "string") {
      if (Buffer.byteLength(preParsed, "utf8") > MAX_BODY_BYTES) {
        const err = new Error("Request payload too large.");
        err.statusCode = 413;
        throw err;
      }
      if (!preParsed.trim()) return {};
      return parseBody(preParsed);
    }
  }

  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error("Request payload too large.");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(parseBody(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}
