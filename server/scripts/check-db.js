/**
 * Safe read-only Neon PostgreSQL connectivity check.
 * - Executes only `SELECT 1 AS ok` (never creates, alters, or deletes tables/data).
 * - Never prints DATABASE_URL, credentials, or raw error messages containing URLs.
 * - Reads DATABASE_URL from process.env or local .env.local (if present).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, query } from "../lib/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envLocalPath = path.resolve(__dirname, "..", "..", ".env.local");

function loadDatabaseUrlFromEnvLocal() {
  if (process.env.DATABASE_URL) return "process.env";
  if (!fs.existsSync(envLocalPath)) return null;

  const lines = fs.readFileSync(envLocalPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (key !== "DATABASE_URL") continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val) {
      process.env.DATABASE_URL = val;
      return ".env.local";
    }
  }
  return null;
}

const source = loadDatabaseUrlFromEnvLocal();
if (!source) {
  console.error(
    "DB_CHECK_SKIPPED: DATABASE_URL is not available locally (no process.env value or .env.local entry)."
  );
  process.exit(2);
}

try {
  const res = await query("SELECT 1 AS ok");
  const ok = res?.rows?.[0]?.ok === 1;
  if (!ok) {
    console.error("DB_CHECK_FAILED: Unexpected query result.");
    process.exit(1);
  }
  console.log(`DB_CHECK_OK: Connected via Neon serverless driver (SELECT 1 succeeded; source=${source}).`);
} catch (err) {
  const code = err?.code ? String(err.code) : "UNKNOWN";
  console.error(`DB_CHECK_FAILED: Unable to connect (code=${code}).`);
  process.exit(1);
} finally {
  await closePool();
}
