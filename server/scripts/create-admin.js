import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as processIn, stdout as processOut } from "node:process";
import { fileURLToPath } from "node:url";
import { closePool, withTransaction } from "../lib/db.js";
import { hashSecret } from "../lib/crypto.js";
import {
  EMAIL_PATTERN,
  PIN_PATTERN,
  USERNAME_PATTERN,
  normalizeEmail,
  normalizeUsername,
  validatePasswordStrength,
} from "../lib/validation.js";

const BOOTSTRAP_ADVISORY_LOCK_ID = 842019374;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENV_LOCAL_PATH = path.resolve(__dirname, "..", "..", ".env.local");

export function loadLocalDevDatabaseUrl(envPath = DEFAULT_ENV_LOCAL_PATH) {
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run local admin setup inside a Production environment.");
  }
  if (!fs.existsSync(envPath)) {
    throw new Error("Local .env.local file not found in emi-loan-system.");
  }

  let dbUrl = "";
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    if (line.slice(0, eqIdx).trim() !== "DATABASE_URL") continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    dbUrl = val;
    break;
  }

  if (!dbUrl || dbUrl.includes("[SENSITIVE]")) {
    throw new Error("DATABASE_URL is missing or still set to [SENSITIVE] in .env.local.");
  }

  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error("DATABASE_URL in .env.local is not a valid URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use postgres:// or postgresql://.");
  }
  if (!parsed.hostname.endsWith(".neon.tech")) {
    throw new Error("DATABASE_URL does not point to a Neon PostgreSQL endpoint.");
  }
  if (parsed.searchParams.get("sslmode") !== "require") {
    throw new Error("DATABASE_URL must require SSL (sslmode=require).");
  }

  const endpointFingerprint = crypto
    .createHash("sha256")
    .update(parsed.hostname)
    .digest("hex")
    .slice(0, 12);

  return {
    databaseUrl: dbUrl,
    isPooled: parsed.hostname.includes("-pooler"),
    endpointFingerprint,
  };
}

export function readMaskedFromStream(promptText, input = processIn, output = processOut, { maskChar = "*" } = {}) {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== "function") {
    return Promise.reject(
      new Error("Interactive TTY terminal is required for masked credential entry.")
    );
  }

  return new Promise((resolve, reject) => {
    const chars = [];
    let escapeState = 0; // ignore ANSI CSI/SS3 escape sequences (e.g. arrow keys)
    const prevRaw = Boolean(input.isRaw);

    const cleanup = () => {
      input.removeListener("data", onData);
      try {
        input.setRawMode(prevRaw);
      } catch {
        // ignore terminal teardown errors
      }
      if (typeof input.pause === "function") input.pause();
    };

    const wipeAndFinish = (err, value) => {
      cleanup();
      if (err) {
        chars.fill("");
        output.write("\n");
        reject(err);
      } else {
        output.write("\n");
        const result = value;
        chars.fill("");
        resolve(result);
      }
    };

    const onData = (chunk) => {
      const str = chunk.toString("utf8");
      for (const ch of str) {
        const code = ch.charCodeAt(0);

        if (escapeState === 1) {
          escapeState = ch === "[" || ch === "O" ? 2 : 0;
          continue;
        }
        if (escapeState === 2) {
          if (code >= 0x40 && code <= 0x7e) escapeState = 0;
          continue;
        }
        if (ch === "\x1b") {
          escapeState = 1;
          continue;
        }
        if (ch === "\u0003") {
          // Ctrl+C abort
          wipeAndFinish(new Error("Input cancelled by user."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          wipeAndFinish(null, chars.join(""));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (chars.length > 0) {
            chars.pop();
            if (maskChar) output.write("\b \b");
          }
          continue;
        }
        if (code < 0x20) continue; // ignore other control bytes

        chars.push(ch);
        if (maskChar) output.write(maskChar);
      }
    };

    output.write(promptText);
    input.setRawMode(true);
    if (typeof input.resume === "function") input.resume();
    input.on("data", onData);
  });
}

async function readPlainPrompts(endpointFingerprint, isPooled) {
  if (!processIn.isTTY || !processOut.isTTY) {
    throw new Error("Interactive TTY terminal is required.");
  }
  const rl = readline.createInterface({ input: processIn, output: processOut });
  try {
    console.log("Initial Administrator Setup (local-dev Neon only)");
    console.log(
      `Target: Neon endpoint fingerprint=${endpointFingerprint} (pooled=${isPooled}, sslmode=require)`
    );
    const confirmation = (
      await rl.question("Type 'local-dev' to confirm this is your local-dev branch: ")
    ).trim();
    if (confirmation !== "local-dev") {
      throw new Error("Confirmation did not match 'local-dev'. Aborted.");
    }
    const username = await rl.question("Admin username (3-40 lowercase a-z, 0-9, ., _, -): ");
    const email = await rl.question("Admin email: ");
    return { username, email };
  } finally {
    rl.close();
  }
}

export function validateAdminInputs({ username, email, password, confirmPassword, pin, confirmPin }) {
  const normUser = normalizeUsername(username);
  const normEmail = normalizeEmail(email);

  if (!USERNAME_PATTERN.test(normUser)) {
    return { ok: false, error: "Username must be 3–40 lowercase letters, digits, ., _, or -." };
  }
  if (!EMAIL_PATTERN.test(normEmail)) {
    return { ok: false, error: "Invalid email address." };
  }
  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.ok) return pwCheck;
  if (password !== confirmPassword) {
    return { ok: false, error: "Password and confirmation do not match." };
  }
  if (!PIN_PATTERN.test(pin)) {
    return { ok: false, error: "PIN must be exactly 4 numeric digits." };
  }
  if (pin !== confirmPin) {
    return { ok: false, error: "PIN and confirmation do not match." };
  }
  return { ok: true, username: normUser, email: normEmail };
}

export async function createSingleInitialAdmin({ username, email, password, pin }) {
  const passwordHash = await hashSecret(password);
  const pinHash = await hashSecret(pin);
  const userId = crypto.randomUUID();

  return withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [BOOTSTRAP_ADVISORY_LOCK_ID]);
    const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM users`);
    if ((countRes.rows[0]?.cnt ?? 0) > 0) {
      throw new Error("An account already exists. Initial administrator setup can only run once.");
    }
    await client.query(
      `INSERT INTO users (id, username, email, role, password_hash, pin_hash)
       VALUES ($1, $2, $3, 'admin', $4, $5)`,
      [userId, username, email, passwordHash, pinHash]
    );
    return { id: userId, username, role: "admin" };
  });
}

async function main() {
  if (process.argv.length > 2) {
    throw new Error("Do not pass credentials or options via command-line arguments.");
  }

  for (const key of ["ADMIN_USERNAME", "ADMIN_EMAIL", "ADMIN_ROLE", "ADMIN_PASSWORD", "ADMIN_PIN"]) {
    if (process.env[key]) {
      throw new Error(`Remove ${key} from environment variables. Use interactive masked prompts instead.`);
    }
  }

  const dbInfo = loadLocalDevDatabaseUrl();
  const prevDbEnv = process.env.DATABASE_URL;
  process.env.DATABASE_URL = dbInfo.databaseUrl;

  try {
    const { username, email } = await readPlainPrompts(
      dbInfo.endpointFingerprint,
      dbInfo.isPooled
    );
    const password = await readMaskedFromStream("Admin password (min 12 chars, masked): ");
    const confirmPassword = await readMaskedFromStream("Confirm password (masked): ");
    const pin = await readMaskedFromStream("4-digit PIN (masked): ");
    const confirmPin = await readMaskedFromStream("Confirm 4-digit PIN (masked): ");

    const checked = validateAdminInputs({
      username,
      email,
      password,
      confirmPassword,
      pin,
      confirmPin,
    });
    if (!checked.ok) {
      throw new Error(checked.error);
    }

    const created = await createSingleInitialAdmin({
      username: checked.username,
      email: checked.email,
      password,
      pin,
    });
    console.log(`Created initial ${created.role} account '${created.username}' (${created.id}).`);
  } finally {
    if (prevDbEnv === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prevDbEnv;
    }
    await closePool();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    await main();
  } catch (err) {
    console.error(`SETUP_ABORTED: ${err?.message || "Unexpected error."}`);
    process.exit(1);
  }
}
