import { Pool, neon, neonConfig } from "@neondatabase/serverless";
import { getConfig } from "./config.js";

if (typeof globalThis.WebSocket === "function") {
  neonConfig.webSocketConstructor = globalThis.WebSocket;
}

let pool = null;
let httpSql = null;
let cachedHttpUrl = "";
let testDbOverride = null;

const requireDatabaseUrl = () => {
  const { databaseUrl } = getConfig();
  if (!databaseUrl) {
    const err = new Error("DATABASE_URL is not configured.");
    err.code = "DB_NOT_CONFIGURED";
    throw err;
  }
  return databaseUrl;
};

export function setDbOverrideForTests(mockDb) {
  testDbOverride = mockDb || null;
}

function getHttpSql() {
  const databaseUrl = requireDatabaseUrl();
  if (!httpSql || cachedHttpUrl !== databaseUrl) {
    httpSql = neon(databaseUrl, { fullResults: true });
    cachedHttpUrl = databaseUrl;
  }
  return httpSql;
}

export function getPool() {
  if (testDbOverride) return testDbOverride;
  if (pool) return pool;

  const databaseUrl = requireDatabaseUrl();
  pool = new Pool({
    connectionString: databaseUrl,
    max: 2,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 8000,
  });

  return pool;
}

const TRANSIENT_NET_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const isTransientConnectionError = (err) => {
  if (!err) return false;
  const code = err?.code || err?.sourceError?.code || err?.sourceError?.cause?.code;
  if (code && TRANSIENT_NET_CODES.has(String(code))) return true;
  if (err?.name === "NeonDbError" && err?.sourceError?.name === "TypeError") return true;
  return false;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Uses Neon's stateless HTTP query transport for single parameterized queries in serverless functions
// with bounded retries strictly for transient DNS/network connection failures.
export async function query(text, params = []) {
  if (testDbOverride) return testDbOverride.query(text, params);
  const delays = [150, 400];
  let lastErr;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await getHttpSql().query(text, params);
    } catch (err) {
      lastErr = err;
      if (attempt < delays.length && isTransientConnectionError(err)) {
        await sleep(delays[attempt]);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// Uses Neon's WebSocket Pool only when interactive multi-statement transactions are required
export async function withTransaction(fn) {
  if (testDbOverride && typeof testDbOverride.withTransaction === "function") {
    return testDbOverride.withTransaction(fn);
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  httpSql = null;
  cachedHttpUrl = "";
}
