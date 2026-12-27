// Runs the real schema, cleanup SQL and sign-in handlers against an in-memory Postgres (PGlite).
// No Neon database or network is used.
import assert from "node:assert/strict";
import fs from "node:fs";
import { Readable } from "node:stream";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import handleApiRequest from "../app.js";
import { auditRetentionDays, runCleanup } from "./cleanup.js";
import { hashSecret, sha256Hex } from "./crypto.js";
import { setDbOverrideForTests } from "./db.js";

const HOUR = 60 * 60 * 1000;
const USER = "00000000-0000-4000-8000-000000000001";
const ORIGIN = "http://localhost:5173";
const PASSWORD = "Correct-Horse-Battery-9!";
const PIN = "4821";
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();

let db;
let passwordHash;
let pinHash;
let lockHeld = false;
let failOn = null;

const run = async (text, params = []) => {
  if (failOn && text.includes(failOn)) throw Object.assign(new Error("boom"), { code: "XX000" });
  return db.query(text, params);
};

// PGlite has one connection, so the advisory lock is modelled here
const withTransaction = async (fn) => {
  let mine = false;
  try {
    return await fn({
      query: async (text, params) => {
        if (!text.includes("pg_try_advisory_xact_lock")) return run(text, params);
        mine = !lockHeld;
        lockHeld = true;
        return { rows: [{ locked: mine }] };
      },
    });
  } finally {
    if (mine) lockHeld = false;
  }
};

before(async () => {
  db = new PGlite();
  await db.exec(fs.readFileSync(new URL("../migrations/001_initial_auth.sql", import.meta.url), "utf8"));
  setDbOverrideForTests({
    query: run,
    withTransaction,
    connect: async () => ({ query: run, release() {} }),
  });
  passwordHash = await hashSecret(PASSWORD);
  pinHash = await hashSecret(PIN);
});

after(async () => {
  setDbOverrideForTests(null);
  await db.close();
});

beforeEach(async () => {
  failOn = null;
  lockHeld = false;
  process.env.APP_ORIGIN = ORIGIN;
  delete process.env.CRON_SECRET;
  delete process.env.AUDIT_LOG_RETENTION_DAYS;
  await db.exec("TRUNCATE security_audit_logs, rate_limits, sessions, users RESTART IDENTITY CASCADE");
  await db.query(
    `INSERT INTO users (id, username, email, role, password_hash, pin_hash,
                        totp_secret_encrypted, totp_recovery_hashes)
     VALUES ($1, 'admin', 'admin@example.test', 'admin', $2, $3, 'totp-secret', '["r1"]')`,
    [USER, passwordHash, pinHash]
  );
});

let sequence = 0;
async function addSession(name, expires, revoked = null) {
  sequence += 1;
  await db.query(
    `INSERT INTO sessions (id, token_hash, user_id, stage, csrf_token_hash, user_agent, expires_at, revoked_at)
     VALUES ($1, $2, $3, 'authenticated', $4, $5, $6, $7)`,
    [
      `10000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
      sha256Hex(`token-${name}`),
      USER,
      sha256Hex("csrf"),
      name,
      expires,
      revoked,
    ]
  );
}
const addLimit = (key, updated, blockedUntil = null) =>
  db.query(
    "INSERT INTO rate_limits (bucket_key, attempt_count, updated_at, blocked_until) VALUES ($1, 1, $2, $3)",
    [key, updated, blockedUntil]
  );
const addLog = (name, days) =>
  db.query(
    "INSERT INTO security_audit_logs (event_type, outcome, created_at) VALUES ($1, 'info', $2)",
    [name, ago(days * 24)]
  );
const column = async (sql) => (await db.query(sql)).rows.map((r) => r.v);
const sessions = () => column("SELECT user_agent AS v FROM sessions ORDER BY 1");
const limits = () => column("SELECT bucket_key AS v FROM rate_limits ORDER BY 1");
const logs = () => column("SELECT event_type AS v FROM security_audit_logs ORDER BY 1");
const users = async () => JSON.stringify((await db.query("SELECT * FROM users")).rows);

async function seed() {
  await addSession("expired", ago(5));
  await addSession("revoked", ago(-5), ago(3));
  await addSession("just-revoked", ago(-5), ago(0.1));
  await addSession("active", ago(-5));
  await addLimit("stale", ago(48));
  await addLimit("recent", ago(23));
  await addLimit("blocked", ago(48), ago(-1));
  await addLog("month-old", 29);
  await addLog("older", 31);
}

test("deletes expired and revoked sessions, keeping active and just-revoked ones", async () => {
  await seed();
  const result = await runCleanup();
  assert.equal(result.deleted.sessions, 2);
  assert.deepEqual(await sessions(), ["active", "just-revoked"]);
});

test("deletes only rate limits idle over 24 hours that are not blocking", async () => {
  await seed();
  assert.equal((await runCleanup()).deleted.rateLimits, 1);
  assert.deepEqual(await limits(), ["blocked", "recent"]);
});

test("keeps every audit log unless a retention of at least 30 days is configured", async () => {
  await seed();
  for (const value of ["", "0", "7", "29", "30.5", "thirty"]) {
    process.env.AUDIT_LOG_RETENTION_DAYS = value;
    assert.equal(auditRetentionDays(), null, value);
    assert.equal((await runCleanup()).deleted.auditLogs, 0);
  }
  process.env.AUDIT_LOG_RETENTION_DAYS = "30";
  assert.equal((await runCleanup()).deleted.auditLogs, 1);
  assert.deepEqual(await logs(), ["month-old"]);
});

test("works through several batches, leaves accounts alone and is idempotent", async () => {
  for (let i = 0; i < 7; i += 1) await addSession(`expired-${i}`, ago(5));
  const original = await users();
  assert.equal((await runCleanup({ batchSize: 3 })).deleted.sessions, 7);
  assert.deepEqual((await runCleanup()).deleted, { sessions: 0, rateLimits: 0, auditLogs: 0 });
  assert.equal(await users(), original);
});

test("only one cleanup runs at a time", async () => {
  await seed();
  const results = await Promise.all([runCleanup(), runCleanup()]);
  assert.deepEqual(results.map((r) => r.ran).sort(), [false, true]);
  assert.equal(results.find((r) => !r.ran).reason, "already_running");
  assert.equal((await runCleanup()).ran, true);
});

test("a failing table is reported without stopping the others", async () => {
  await seed();
  failOn = "DELETE FROM sessions";
  const result = await runCleanup();
  assert.deepEqual(result.failed, [{ step: "sessions", code: "XX000" }]);
  assert.equal(result.deleted.rateLimits, 1);
  assert.equal((await sessions()).length, 4);
});

async function call(method, url, { headers = {}, body, jar } = {}) {
  const all = { origin: ORIGIN, ...headers };
  if (jar) {
    all.cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
    if (jar.los_csrf) all["x-csrf-token"] = jar.los_csrf;
  }
  const req = Object.assign(Readable.from([]), { method, url, headers: all, socket: {}, body });
  const out = {};
  const res = {
    setHeader: (k, v) => {
      out[k] = v;
    },
    getHeader: (k) => out[k],
    end(text) {
      this.body = text ? JSON.parse(text) : {};
    },
  };
  await handleApiRequest(req, res);
  for (const cookie of jar ? out["Set-Cookie"] || [] : []) {
    const [name, value] = cookie.split(";")[0].split("=");
    jar[name] = value;
  }
  return { status: res.statusCode, body: res.body };
}

const cron = (authorization) =>
  call("GET", "/api/cron/cleanup", { headers: authorization ? { authorization } : {} });

for (const [label, secret] of [
  ["a missing", undefined],
  ["an empty", ""],
  ["a 31-character", "s".repeat(31)],
]) {
  test(`${label} CRON_SECRET disables the cleanup endpoint`, async () => {
    await addSession("expired", ago(5));
    if (secret !== undefined) process.env.CRON_SECRET = secret;
    // Including a caller who presents exactly what is configured
    for (const header of [undefined, "Bearer ", `Bearer ${secret}`, `Bearer ${"s".repeat(32)}`]) {
      assert.equal((await cron(header)).status, 401, String(header));
    }
    assert.deepEqual(await sessions(), ["expired"]);
  });
}

test("a 32-character CRON_SECRET rejects incorrect credentials", async () => {
  await addSession("expired", ago(5));
  const secret = "s".repeat(32);
  process.env.CRON_SECRET = secret;
  for (const header of [
    undefined,
    secret,
    `Bearer ${"x".repeat(32)}`,
    `Bearer ${secret.slice(1)}`,
    `Bearer ${secret}s`,
  ]) {
    assert.equal((await cron(header)).status, 401, String(header));
  }
  assert.deepEqual(await sessions(), ["expired"]);
});

test("the correct 32-character CRON_SECRET runs cleanup", async () => {
  await addSession("expired", ago(5));
  process.env.CRON_SECRET = "s".repeat(32);
  const ok = await cron(`Bearer ${process.env.CRON_SECRET}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.result.deleted.sessions, 1);
  assert.deepEqual(await sessions(), []);
});

test("sign-in works, survives cleanup, and still works when cleanup fails", async () => {
  const signIn = async () => {
    const jar = {};
    const login = await call("POST", "/api/auth/login", {
      jar,
      body: { identifier: "admin", password: PASSWORD },
    });
    assert.equal(login.status, 200);
    assert.equal((await call("POST", "/api/auth/verify-pin", { jar, body: { pin: PIN } })).status, 200);
    return jar;
  };
  const isSignedIn = async (jar) =>
    (await call("GET", "/api/auth/session", { jar: { ...jar } })).status === 200;

  const jar = await signIn();
  await runCleanup();
  assert.equal(await isSignedIn(jar), true);

  failOn = "DELETE FROM sessions";
  assert.equal((await runCleanup()).failed.length, 1);
  assert.equal(await isSignedIn(await signIn()), true);
});
