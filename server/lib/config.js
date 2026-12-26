const parsePositiveInt = (raw, fallback, min, max) => {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
};

const normalizeOrigin = (value) => {
  const trimmed = String(value ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.origin;
  } catch {
    return "";
  }
};

export function getConfig() {
  const nodeEnv = process.env.NODE_ENV || "development";
  const isProd = nodeEnv === "production" || Boolean(process.env.VERCEL);
  const allowInsecureLocalCookies =
    !isProd && process.env.ALLOW_INSECURE_LOCAL_COOKIES === "true";

  const appOrigin = normalizeOrigin(process.env.APP_ORIGIN);
  const extraOrigins = String(process.env.ADDITIONAL_ALLOWED_ORIGINS || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);

  const allowedOrigins = new Set([
    ...(appOrigin ? [appOrigin] : []),
    ...extraOrigins,
  ]);

  const sessionIdleMinutes = parsePositiveInt(
    process.env.SESSION_IDLE_MINUTES,
    30,
    1,
    240
  );
  const sessionAbsoluteHours = parsePositiveInt(
    process.env.SESSION_ABSOLUTE_HOURS,
    2,
    1,
    24
  );

  return {
    nodeEnv,
    isProd,
    secureCookies: isProd || !allowInsecureLocalCookies,
    databaseUrl: process.env.DATABASE_URL || "",
    dataEncryptionKey: process.env.DATA_ENCRYPTION_KEY || "",
    appOrigin,
    allowedOrigins,
    adminBootstrapSecret: process.env.ADMIN_BOOTSTRAP_SECRET || "",
    sessionIdleMs: sessionIdleMinutes * 60 * 1000,
    sessionAbsoluteMs: sessionAbsoluteHours * 60 * 60 * 1000,
    preAuthTtlMs: 5 * 60 * 1000,
    sessionCookieName: isProd ? "__Host-los_session" : "los_session",
    csrfCookieName: isProd ? "__Host-los_csrf" : "los_csrf",
    sessionIdleMinutes,
    sessionAbsoluteHours,
  };
}
