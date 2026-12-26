import crypto from "node:crypto";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as processIn, stdout as processOut } from "node:process";
import { fileURLToPath } from "node:url";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { hashSecret, timingSafeEqualStr } from "../lib/crypto.js";
import { readMaskedFromStream, validateAdminInputs } from "./create-admin.js";

// Matches handleBootstrap in server/handlers/auth.js and create-admin.js so CLI and HTTP
// bootstrap attempts are serialized by the same PostgreSQL transaction advisory lock.
export const BOOTSTRAP_ADVISORY_LOCK_ID = 842019374;
export const REQUIRED_MIGRATION_ID = "001_initial_auth.sql";
export const POOL_CONNECTION_TIMEOUT_MS = 15000;
export const CONNECT_RETRY_DELAYS_MS = [300, 800];

const SAFE_CODE_PATTERN = /^[A-Z0-9_]{1,24}$/;
const TRANSIENT_CONNECT_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "UND_ERR_CONNECT_TIMEOUT",
]);

// Full 64-character SHA-256 digests of Neon hostnames (no hostnames or credentials stored here).
export const EXPECTED_PROD_HOST_SHA256 =
  "1fd6f1a21417bd2299bfeca2cf91e5df72b2c1c651f91aee5aa76889deecd774";
export const FORBIDDEN_LOCAL_DEV_HOST_SHA256 =
  "653a0d0d68bbf16caf9b8a5244a495fe126b990507ce881cc10586a9b9f4e629";

const DISALLOWED_ENV_KEYS = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL",
  "POSTGRES_URL_NON_POOLING",
  "PGHOST",
  "PGHOST_UNPOOLED",
  "PGPORT",
  "PGUSER",
  "PGPASSWORD",
  "PGDATABASE",
  "PGSSLMODE",
  "ADMIN_USERNAME",
  "ADMIN_EMAIL",
  "ADMIN_ROLE",
  "ADMIN_PASSWORD",
  "ADMIN_PIN",
];

export class SafeSetupError extends Error {
  constructor(message) {
    super(message);
    this.name = "SafeSetupError";
    this.isSafe = true;
  }
}

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value ?? ""), "utf8").digest("hex");
}

const isErrorEventLike = (err) =>
  Boolean(
    err &&
      typeof err === "object" &&
      (err.constructor?.name === "ErrorEvent" || err.type === "error")
  );

export function extractSafeErrorCode(err) {
  const candidates = [
    err?.code,
    err?.error?.code,
    err?.error?.cause?.code,
    err?.cause?.code,
    err?.sourceError?.code,
    err?.sourceError?.cause?.code,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && SAFE_CODE_PATTERN.test(candidate)) {
      return candidate;
    }
  }
  return "";
}

export function isTransientConnectError(err) {
  if (!err) return false;
  const code = extractSafeErrorCode(err);
  if (isErrorEventLike(err)) {
    return !code || TRANSIENT_CONNECT_CODES.has(code);
  }
  return Boolean(code && TRANSIENT_CONNECT_CODES.has(code));
}

export function sanitizeErrorMessage(err) {
  if (err?.isSafe && typeof err.message === "string" && err.message.trim()) {
    return err.message;
  }
  const code = extractSafeErrorCode(err);
  if (isErrorEventLike(err)) {
    return code
      ? `Database WebSocket connection failed (ErrorEvent, code=${code}).`
      : "Database WebSocket connection failed (ErrorEvent).";
  }
  return code
    ? `Unexpected setup failure (code=${code}).`
    : "Unexpected setup failure.";
}

export function assertNoDisallowedEnvOrArgs({ argv = process.argv, env = process.env } = {}) {
  if (argv.length > 2) {
    throw new SafeSetupError("Do not pass credentials, URLs, or options via command-line arguments.");
  }
  if (env.VERCEL) {
    throw new SafeSetupError("Refusing to run Production admin bootstrap inside a Vercel runtime.");
  }
  for (const key of DISALLOWED_ENV_KEYS) {
    if (Object.prototype.hasOwnProperty.call(env, key) && env[key] !== undefined) {
      throw new SafeSetupError(
        `Remove ${key} from environment variables. Enter inputs privately at the interactive prompt.`
      );
    }
  }
}

export function validateProductionDatabaseUrl(
  rawUrl,
  {
    expectedHostSha256 = EXPECTED_PROD_HOST_SHA256,
    forbiddenLocalHostSha256 = FORBIDDEN_LOCAL_DEV_HOST_SHA256,
  } = {}
) {
  const dbUrl = String(rawUrl ?? "").trim();
  if (!dbUrl || dbUrl.includes("[SENSITIVE]")) {
    throw new SafeSetupError("Production DATABASE_URL is missing or contains a [SENSITIVE] placeholder.");
  }

  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new SafeSetupError("Supplied Production DATABASE_URL is not a valid URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new SafeSetupError("Production DATABASE_URL must use postgres:// or postgresql://.");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith(".aws.neon.tech")) {
    throw new SafeSetupError("Production DATABASE_URL must target a Neon AWS PostgreSQL endpoint.");
  }
  if (!host.includes("-pooler.")) {
    throw new SafeSetupError("Production DATABASE_URL must use a pooled Neon endpoint (-pooler.).");
  }
  const sslModes = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    if (k.toLowerCase() === "sslmode") sslModes.push(v);
  }
  if (sslModes.length !== 1 || sslModes[0] !== "require") {
    throw new SafeSetupError(
      "Production DATABASE_URL must specify exactly one sslmode=require parameter."
    );
  }
  if (!parsed.pathname || parsed.pathname === "/") {
    throw new SafeSetupError("Production DATABASE_URL must include a database name.");
  }

  const hostHash = sha256Hex(host);
  if (timingSafeEqualStr(hostHash, forbiddenLocalHostSha256)) {
    throw new SafeSetupError("Refused: supplied URL points to the local-dev branch, not Production main.");
  }
  if (!timingSafeEqualStr(hostHash, expectedHostSha256)) {
    throw new SafeSetupError(
      "Refused: supplied URL does not match the pinned Neon Production main endpoint."
    );
  }

  return {
    databaseUrl: dbUrl,
    isPooled: true,
    sslMode: "require",
    endpointFingerprint: hostHash.slice(0, 12),
    endpointSha256: hostHash,
  };
}

export function confirmProductionBranch(confirmationInput) {
  const trimmed = String(confirmationInput ?? "").trim();
  if (trimmed !== "main") {
    throw new SafeSetupError("Branch confirmation did not match 'main' exactly. Aborted.");
  }
  return true;
}

// Mirrors server/lib/db.js Pool & transaction semantics without writing to process.env.DATABASE_URL.
export function createInMemoryPool(databaseUrl) {
  if (typeof globalThis.WebSocket === "function") {
    neonConfig.webSocketConstructor = globalThis.WebSocket;
  }
  return new Pool({
    connectionString: databaseUrl,
    max: 1,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
  });
}

export async function connectWithRetry(
  pool,
  {
    delaysMs = CONNECT_RETRY_DELAYS_MS,
    sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = {}
) {
  let lastErr;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return await pool.connect();
    } catch (err) {
      lastErr = err;
      if (attempt < delaysMs.length && isTransientConnectError(err)) {
        await sleepFn(delaysMs[attempt]);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function closePoolSafely(pool) {
  if (!pool || typeof pool.end !== "function") return;
  try {
    await pool.end();
  } catch {
    // Never let pool teardown errors expose connection details or mask the original error.
  }
}

export async function executeWithManagedPool(pool, fn) {
  try {
    return await fn(pool);
  } finally {
    await closePoolSafely(pool);
  }
}

export async function runWithTransaction(pool, fn, connectOptions = undefined) {
  const client = await connectWithRetry(pool, connectOptions);
  let releaseErr;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    releaseErr = err;
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original failure without exposing driver internals
    }
    throw err;
  } finally {
    client.release(releaseErr);
  }
}

export async function createProductionInitialAdmin(
  { username, email, password, pin },
  {
    withTransactionFn,
    hashSecretFn = hashSecret,
    uuidFn = () => crypto.randomUUID(),
  } = {}
) {
  if (typeof withTransactionFn !== "function") {
    throw new SafeSetupError("Transaction executor is required.");
  }

  const passwordHash = await hashSecretFn(password);
  const pinHash = await hashSecretFn(pin);
  const userId = uuidFn();

  return withTransactionFn(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [BOOTSTRAP_ADVISORY_LOCK_ID]);

    const migRes = await client.query(
      `SELECT 1 FROM schema_migrations WHERE id = $1`,
      [REQUIRED_MIGRATION_ID]
    );
    if ((migRes.rowCount ?? migRes.rows?.length ?? 0) === 0) {
      throw new SafeSetupError(
        `Required migration ${REQUIRED_MIGRATION_ID} is not applied on target database. Aborted.`
      );
    }

    const countRes = await client.query(
      `SELECT
         COUNT(*)::int AS total_users,
         COUNT(*) FILTER (WHERE role = 'admin' AND is_active = TRUE)::int AS active_admins
       FROM users`
    );
    const totalUsers = countRes.rows[0]?.total_users ?? 0;
    const activeAdmins = countRes.rows[0]?.active_admins ?? 0;

    if (activeAdmins > 0) {
      throw new SafeSetupError("Refused: an active administrator account already exists.");
    }
    if (totalUsers > 0) {
      throw new SafeSetupError(
        "Refused: an account already exists. Initial administrator setup can only run once."
      );
    }

    await client.query(
      `INSERT INTO users (id, username, email, role, password_hash, pin_hash)
       VALUES ($1, $2, $3, 'admin', $4, $5)`,
      [userId, username, email, passwordHash, pinHash]
    );

    await client.query(
      `INSERT INTO security_audit_logs
         (event_type, user_id, actor_user_id, outcome, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, 'success', NULL, NULL, $4::jsonb)`,
      [
        "admin_bootstrapped",
        userId,
        userId,
        JSON.stringify({ role: "admin", method: "cli_prod_one_time" }),
      ]
    );

    return { id: userId, role: "admin" };
  });
}

export async function promptPlainLine(promptText, input = processIn, output = processOut) {
  const rl = readline.createInterface({ input, output });
  try {
    return await rl.question(promptText);
  } finally {
    rl.close();
  }
}

async function readMaskedSafely(readMaskedFn, promptText, input, output, options) {
  try {
    return await readMaskedFn(promptText, input, output, options);
  } catch (err) {
    if (err?.isSafe) throw err;
    const msg = String(err?.message || "");
    if (/cancel/i.test(msg)) {
      throw new SafeSetupError("Input cancelled by user.");
    }
    if (/tty/i.test(msg)) {
      throw new SafeSetupError("Interactive TTY terminal is required for masked credential entry.");
    }
    throw new SafeSetupError("Masked input failed.");
  }
}

export async function collectInteractiveInputs({
  input = processIn,
  output = processOut,
  readMaskedFn = readMaskedFromStream,
  readPlainFn = promptPlainLine,
  urlValidationOptions = undefined,
} = {}) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== "function") {
    throw new SafeSetupError("Interactive TTY terminal is required for masked credential entry.");
  }

  output.write("One-Time Production Administrator Setup (Neon neon-green-clock -> main)\n");
  output.write("All credentials stay strictly in memory and are never saved or printed.\n");

  const rawDbUrl = await readMaskedSafely(
    readMaskedFn,
    "Production pooled DATABASE_URL (hidden, paste then Enter): ",
    input,
    output,
    { maskChar: "" }
  );
  const dbInfo = validateProductionDatabaseUrl(rawDbUrl, urlValidationOptions);

  output.write(
    `Verified endpoint fingerprint=${dbInfo.endpointFingerprint} (pooled=${dbInfo.isPooled}, sslmode=${dbInfo.sslMode})\n`
  );
  output.write("Verify in Neon Console that this endpoint belongs to neon-green-clock -> main.\n");

  const branchConfirm = await readPlainFn(
    "Type 'main' exactly to confirm Production target: ",
    input,
    output
  );
  confirmProductionBranch(branchConfirm);

  const username = await readPlainFn(
    "Admin username (3-40 lowercase a-z, 0-9, ., _, -): ",
    input,
    output
  );
  const email = await readPlainFn("Admin email: ", input, output);

  const password = await readMaskedSafely(
    readMaskedFn,
    "Admin password (min 12 chars, masked): ",
    input,
    output,
    { maskChar: "*" }
  );
  const confirmPassword = await readMaskedSafely(
    readMaskedFn,
    "Confirm password (masked): ",
    input,
    output,
    { maskChar: "*" }
  );
  const pin = await readMaskedSafely(
    readMaskedFn,
    "4-digit PIN (masked): ",
    input,
    output,
    { maskChar: "*" }
  );
  const confirmPin = await readMaskedSafely(
    readMaskedFn,
    "Confirm 4-digit PIN (masked): ",
    input,
    output,
    { maskChar: "*" }
  );

  const checked = validateAdminInputs({
    username,
    email,
    password,
    confirmPassword,
    pin,
    confirmPin,
  });
  if (!checked.ok) {
    throw new SafeSetupError(checked.error);
  }

  return {
    dbInfo,
    credentials: {
      username: checked.username,
      email: checked.email,
      password,
      pin,
    },
  };
}

async function main() {
  assertNoDisallowedEnvOrArgs();
  const { dbInfo, credentials } = await collectInteractiveInputs();

  const pool = createInMemoryPool(dbInfo.databaseUrl);
  const created = await executeWithManagedPool(pool, (managedPool) =>
    createProductionInitialAdmin(credentials, {
      withTransactionFn: (fn) => runWithTransaction(managedPool, fn),
    })
  );
  processOut.write(
    `Created initial Production admin account (role=${created.role}, id=${created.id}).\n`
  );
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    await main();
  } catch (err) {
    process.stderr.write(`PROD_SETUP_ABORTED: ${sanitizeErrorMessage(err)}\n`);
    process.exit(1);
  }
}
