import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { verifySecret } from "../lib/crypto.js";
import { readMaskedFromStream } from "./create-admin.js";
import {
  BOOTSTRAP_ADVISORY_LOCK_ID,
  CONNECT_RETRY_DELAYS_MS,
  EXPECTED_PROD_HOST_SHA256,
  FORBIDDEN_LOCAL_DEV_HOST_SHA256,
  POOL_CONNECTION_TIMEOUT_MS,
  REQUIRED_MIGRATION_ID,
  SafeSetupError,
  assertNoDisallowedEnvOrArgs,
  closePoolSafely,
  collectInteractiveInputs,
  confirmProductionBranch,
  connectWithRetry,
  createProductionInitialAdmin,
  executeWithManagedPool,
  isTransientConnectError,
  runWithTransaction,
  sanitizeErrorMessage,
  sha256Hex,
  validateProductionDatabaseUrl,
} from "./create-prod-admin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.join(__dirname, "create-prod-admin.js");

const DUMMY_PROD_HOST = "ep-mock-prod-pooler.c-0.ap-southeast-1.aws.neon.tech";
const DUMMY_LOCAL_HOST = "ep-mock-local-pooler.c-0.ap-southeast-1.aws.neon.tech";
const DUMMY_PROD_URL = `postgresql://mock_user:mock_secret_pw@${DUMMY_PROD_HOST}/neondb?sslmode=require&channel_binding=require`;
const DUMMY_LOCAL_URL = `postgresql://mock_user:mock_secret_pw@${DUMMY_LOCAL_HOST}/neondb?sslmode=require`;
const TEST_URL_OPTS = {
  expectedHostSha256: sha256Hex(DUMMY_PROD_HOST),
  forbiddenLocalHostSha256: sha256Hex(DUMMY_LOCAL_HOST),
};

const VALID_CREDS = {
  username: "test-admin",
  email: "admin@example.invalid",
  password: "Mock!Password#2026",
  pin: "4829",
};

function createMockDbState({ migrationApplied = true, users = [], failOnAuditInsert = false } = {}) {
  const state = {
    migrationApplied,
    users: [...users],
    auditLogs: [],
    txLog: [],
    lockQueue: Promise.resolve(),
  };

  async function withTransaction(fn) {
    let txUsers = [];
    let txAuditLogs = [];

    const client = {
      released: false,
      holdingLock: null,
      async query(sql, params = []) {
        const normalized = sql.replace(/\s+/g, " ").trim();
        state.txLog.push(normalized);

        if (normalized === "BEGIN") {
          txUsers = [];
          txAuditLogs = [];
          return { rows: [], rowCount: 0 };
        }
        if (normalized === "COMMIT") {
          state.users.push(...txUsers);
          state.auditLogs.push(...txAuditLogs);
          txUsers = [];
          txAuditLogs = [];
          return { rows: [], rowCount: 0 };
        }
        if (normalized === "ROLLBACK") {
          txUsers = [];
          txAuditLogs = [];
          return { rows: [], rowCount: 0 };
        }
        if (normalized.startsWith("SELECT pg_advisory_xact_lock")) {
          assert.equal(params[0], BOOTSTRAP_ADVISORY_LOCK_ID);
          let releaseLock;
          const next = new Promise((r) => {
            releaseLock = r;
          });
          const prev = state.lockQueue;
          state.lockQueue = prev.then(() => next);
          await prev;
          client.holdingLock = releaseLock;
          return { rows: [{ pg_advisory_xact_lock: "" }], rowCount: 1 };
        }
        if (normalized.startsWith("SELECT 1 FROM schema_migrations")) {
          assert.equal(params[0], REQUIRED_MIGRATION_ID);
          return state.migrationApplied
            ? { rows: [{ "?column?": 1 }], rowCount: 1 }
            : { rows: [], rowCount: 0 };
        }
        if (normalized.includes("FROM users") && normalized.includes("active_admins")) {
          const visibleUsers = [...state.users, ...txUsers];
          const totalUsers = visibleUsers.length;
          const activeAdmins = visibleUsers.filter((u) => u.role === "admin" && u.is_active).length;
          return {
            rows: [{ total_users: totalUsers, active_admins: activeAdmins }],
            rowCount: 1,
          };
        }
        if (normalized.startsWith("INSERT INTO users")) {
          const [id, username, email, passwordHash, pinHash] = params;
          txUsers.push({
            id,
            username,
            email,
            role: "admin",
            is_active: true,
            password_hash: passwordHash,
            pin_hash: pinHash,
          });
          return { rows: [], rowCount: 1 };
        }
        if (normalized.startsWith("INSERT INTO security_audit_logs")) {
          if (failOnAuditInsert) {
            const err = new Error(`audit insert failed url=${DUMMY_PROD_URL}`);
            err.code = "42P01";
            throw err;
          }
          const [eventType, userId, actorUserId, metadataJson] = params;
          txAuditLogs.push({
            eventType,
            userId,
            actorUserId,
            metadata: JSON.parse(metadataJson),
          });
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected mock SQL: ${normalized}`);
      },
      release() {
        client.released = true;
        if (client.holdingLock) {
          const fnRelease = client.holdingLock;
          client.holdingLock = null;
          fnRelease();
        }
      },
    };

    const pool = {
      async connect() {
        return client;
      },
    };

    return runWithTransaction(pool, fn);
  }

  return { state, withTransaction };
}

function createFakeTty() {
  const input = new PassThrough();
  const output = new PassThrough();
  input.isTTY = true;
  output.isTTY = true;
  input.isRaw = false;
  input.setRawMode = (mode) => {
    input.isRaw = Boolean(mode);
  };
  let captured = "";
  output.on("data", (chunk) => {
    captured += chunk.toString("utf8");
  });
  return { input, output, getOutput: () => captured };
}

test("pinned SHA-256 constants are valid, distinct 64-char hex digests", () => {
  assert.match(EXPECTED_PROD_HOST_SHA256, /^[0-9a-f]{64}$/);
  assert.match(FORBIDDEN_LOCAL_DEV_HOST_SHA256, /^[0-9a-f]{64}$/);
  assert.notEqual(EXPECTED_PROD_HOST_SHA256, FORBIDDEN_LOCAL_DEV_HOST_SHA256);
  assert.equal(BOOTSTRAP_ADVISORY_LOCK_ID, 842019374);
});

test("assertNoDisallowedEnvOrArgs blocks CLI args, VERCEL, and credential/PG* env vars even when empty", () => {
  assert.doesNotThrow(() => assertNoDisallowedEnvOrArgs({ argv: ["node", "script"], env: {} }));
  assert.throws(
    () => assertNoDisallowedEnvOrArgs({ argv: ["node", "script", "--flag"], env: {} }),
    SafeSetupError
  );
  assert.throws(
    () => assertNoDisallowedEnvOrArgs({ argv: ["node", "script"], env: { VERCEL: "1" } }),
    SafeSetupError
  );
  for (const key of [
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
  ]) {
    assert.throws(
      () => assertNoDisallowedEnvOrArgs({ argv: ["node", "script"], env: { [key]: "value" } }),
      SafeSetupError
    );
    assert.throws(
      () => assertNoDisallowedEnvOrArgs({ argv: ["node", "script"], env: { [key]: "" } }),
      SafeSetupError
    );
  }
});

test("validateProductionDatabaseUrl accepts pinned pooled Neon SSL URL and rejects invalid endpoints", () => {
  const ok = validateProductionDatabaseUrl(DUMMY_PROD_URL, TEST_URL_OPTS);
  assert.equal(ok.isPooled, true);
  assert.equal(ok.sslMode, "require");
  assert.equal(ok.endpointSha256, TEST_URL_OPTS.expectedHostSha256);
  assert.equal(ok.endpointFingerprint, TEST_URL_OPTS.expectedHostSha256.slice(0, 12));

  // Default pinned constants must reject mock/unpinned hosts
  assert.throws(() => validateProductionDatabaseUrl(DUMMY_PROD_URL), SafeSetupError);

  const badUrls = [
    "",
    "[SENSITIVE]",
    "not-a-url",
    `http://${DUMMY_PROD_HOST}/neondb?sslmode=require`,
    `postgresql://u:p@example.com/neondb?sslmode=require`,
    `postgresql://u:p@ep-mock-direct.c-0.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/neondb`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/neondb?sslmode=disable`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/neondb?sslmode=require&sslmode=disable`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/neondb?sslmode=require&sslmode=require`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/neondb?sslmode=require&SSLMODE=disable`,
    `postgresql://u:p@${DUMMY_PROD_HOST}/?sslmode=require`,
    DUMMY_LOCAL_URL,
    `postgresql://u:p@ep-unknown-pooler.c-0.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`,
  ];
  for (const bad of badUrls) {
    assert.throws(() => validateProductionDatabaseUrl(bad, TEST_URL_OPTS), SafeSetupError);
  }
});

test("confirmProductionBranch requires exact lowercase 'main'", () => {
  assert.equal(confirmProductionBranch("main"), true);
  assert.equal(confirmProductionBranch("  main  "), true);
  for (const wrong of ["", "MAIN", "Main", "local-dev", "prod", "main-2"]) {
    assert.throws(() => confirmProductionBranch(wrong), SafeSetupError);
  }
});

test("createProductionInitialAdmin succeeds once with Argon2id hashes, advisory lock, and sanitized audit log", async () => {
  const { state, withTransaction } = createMockDbState();
  const prevEnvDb = process.env.DATABASE_URL;

  const created = await createProductionInitialAdmin(VALID_CREDS, {
    withTransactionFn: withTransaction,
  });

  assert.equal(created.role, "admin");
  assert.match(created.id, /^[0-9a-f-]{36}$/i);
  assert.equal(state.users.length, 1);
  assert.equal(state.users[0].username, VALID_CREDS.username);
  assert.equal(state.users[0].email, VALID_CREDS.email);
  assert.equal(state.users[0].role, "admin");
  assert.match(state.users[0].password_hash, /^\$argon2id\$/);
  assert.match(state.users[0].pin_hash, /^\$argon2id\$/);
  assert.equal(await verifySecret(state.users[0].password_hash, VALID_CREDS.password), true);
  assert.equal(await verifySecret(state.users[0].pin_hash, VALID_CREDS.pin), true);

  assert.equal(state.txLog[0], "BEGIN");
  assert.equal(state.txLog[1], "SELECT pg_advisory_xact_lock($1)");
  assert.equal(state.txLog[state.txLog.length - 1], "COMMIT");
  assert.equal(state.auditLogs.length, 1);
  assert.deepEqual(state.auditLogs[0].metadata, {
    role: "admin",
    method: "cli_prod_one_time",
  });
  const auditJson = JSON.stringify(state.auditLogs[0]);
  assert.equal(auditJson.includes(VALID_CREDS.password), false);
  assert.equal(auditJson.includes(VALID_CREDS.pin), false);
  assert.equal(auditJson.includes(VALID_CREDS.email), false);
  assert.equal(process.env.DATABASE_URL, prevEnvDb);
});

test("refuses duplicate active admin and existing non-admin user without inserting or committing", async () => {
  const activeAdminMock = createMockDbState({
    users: [{ id: "u1", role: "admin", is_active: true }],
  });
  await assert.rejects(
    () =>
      createProductionInitialAdmin(VALID_CREDS, {
        withTransactionFn: activeAdminMock.withTransaction,
      }),
    /active administrator account already exists/i
  );
  assert.equal(activeAdminMock.state.users.length, 1);
  assert.equal(activeAdminMock.state.auditLogs.length, 0);
  assert.ok(activeAdminMock.state.txLog.includes("ROLLBACK"));
  assert.equal(activeAdminMock.state.txLog.includes("COMMIT"), false);

  const nonAdminMock = createMockDbState({
    users: [{ id: "u2", role: "user", is_active: true }],
  });
  await assert.rejects(
    () =>
      createProductionInitialAdmin(VALID_CREDS, {
        withTransactionFn: nonAdminMock.withTransaction,
      }),
    /only run once/i
  );
  assert.equal(nonAdminMock.state.users.length, 1);
  assert.ok(nonAdminMock.state.txLog.includes("ROLLBACK"));
});

test("refuses when migration 001_initial_auth.sql is not applied", async () => {
  const unmigrated = createMockDbState({ migrationApplied: false });
  await assert.rejects(
    () =>
      createProductionInitialAdmin(VALID_CREDS, {
        withTransactionFn: unmigrated.withTransaction,
      }),
    /001_initial_auth\.sql is not applied/i
  );
  assert.equal(unmigrated.state.users.length, 0);
  assert.ok(unmigrated.state.txLog.includes("ROLLBACK"));
});

test("runWithTransaction rolls back and releases client on failure; sanitizeErrorMessage strips secrets", async () => {
  const events = [];
  let releaseArg;
  const driverErr = new Error(`Connection failed for ${DUMMY_PROD_URL} password=${VALID_CREDS.password}`);
  driverErr.code = "ECONNRESET";

  const mockPool = {
    async connect() {
      return {
        async query(sql) {
          events.push(sql);
        },
        release(arg) {
          releaseArg = arg;
          events.push("RELEASE");
        },
      };
    },
  };

  await assert.rejects(
    () =>
      runWithTransaction(mockPool, async () => {
        throw driverErr;
      }),
    (err) => err === driverErr
  );

  assert.deepEqual(events, ["BEGIN", "ROLLBACK", "RELEASE"]);
  assert.equal(releaseArg, driverErr);

  const sanitized = sanitizeErrorMessage(driverErr);
  assert.equal(sanitized, "Unexpected setup failure (code=ECONNRESET).");
  assert.equal(sanitized.includes(DUMMY_PROD_HOST), false);
  assert.equal(sanitized.includes("mock_secret_pw"), false);
  assert.equal(sanitized.includes(VALID_CREDS.password), false);
});

test("concurrent initial-admin invocations serialize on advisory lock and only one succeeds", async () => {
  const { state, withTransaction } = createMockDbState();
  const fakeHash = async () => "$argon2id$mockhash";

  const results = await Promise.allSettled([
    createProductionInitialAdmin(VALID_CREDS, {
      withTransactionFn: withTransaction,
      hashSecretFn: fakeHash,
    }),
    createProductionInitialAdmin(
      { ...VALID_CREDS, username: "second-admin", email: "second@example.invalid" },
      { withTransactionFn: withTransaction, hashSecretFn: fakeHash }
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason.message, /already exists/i);
  assert.equal(state.users.length, 1);
  assert.equal(state.auditLogs.length, 1);
});

test("interactive prompts use maskChar '' for DATABASE_URL, '*' for password/PIN, and reject wrong branch", async () => {
  const maskOptionsSeen = [];
  const plainAnswers = ["main", VALID_CREDS.username, VALID_CREDS.email];
  const maskedAnswers = [
    DUMMY_PROD_URL,
    VALID_CREDS.password,
    VALID_CREDS.password,
    VALID_CREDS.pin,
    VALID_CREDS.pin,
  ];
  let plainIdx = 0;
  let maskIdx = 0;
  const tty = createFakeTty();

  const collected = await collectInteractiveInputs({
    input: tty.input,
    output: tty.output,
    urlValidationOptions: TEST_URL_OPTS,
    readPlainFn: async () => plainAnswers[plainIdx++],
    readMaskedFn: async (prompt, _in, _out, opts) => {
      maskOptionsSeen.push({ prompt, maskChar: opts?.maskChar });
      return maskedAnswers[maskIdx++];
    },
  });

  assert.equal(maskOptionsSeen.length, 5);
  assert.equal(maskOptionsSeen[0].maskChar, "");
  assert.equal(maskOptionsSeen[1].maskChar, "*");
  assert.equal(maskOptionsSeen[2].maskChar, "*");
  assert.equal(maskOptionsSeen[3].maskChar, "*");
  assert.equal(maskOptionsSeen[4].maskChar, "*");
  assert.equal(collected.dbInfo.databaseUrl, DUMMY_PROD_URL);
  assert.equal(tty.getOutput().includes(DUMMY_PROD_HOST), false);
  assert.equal(tty.getOutput().includes("mock_secret_pw"), false);
  assert.equal(tty.getOutput().includes(VALID_CREDS.password), false);
  assert.equal(tty.getOutput().includes(VALID_CREDS.pin), false);

  // Wrong branch confirmation aborts before asking for username/email/password/PIN
  let askedAfterBranch = false;
  let bIdx = 0;
  const tty2 = createFakeTty();
  await assert.rejects(
    () =>
      collectInteractiveInputs({
        input: tty2.input,
        output: tty2.output,
        urlValidationOptions: TEST_URL_OPTS,
        readPlainFn: async () => {
          bIdx += 1;
          if (bIdx > 1) askedAfterBranch = true;
          return "local-dev";
        },
        readMaskedFn: async () => DUMMY_PROD_URL,
      }),
    /did not match 'main'/i
  );
  assert.equal(askedAfterBranch, false);

  // Mismatched password confirmation fails validation
  const pBad = ["main", VALID_CREDS.username, VALID_CREDS.email];
  const mBad = [DUMMY_PROD_URL, VALID_CREDS.password, "Different!Pass#99", VALID_CREDS.pin, VALID_CREDS.pin];
  let pi = 0;
  let mi = 0;
  const tty3 = createFakeTty();
  await assert.rejects(
    () =>
      collectInteractiveInputs({
        input: tty3.input,
        output: tty3.output,
        urlValidationOptions: TEST_URL_OPTS,
        readPlainFn: async () => pBad[pi++],
        readMaskedFn: async () => mBad[mi++],
      }),
    /do not match/i
  );
});

test("failure of security_audit_logs INSERT rolls back users INSERT atomically", async () => {
  const auditFailMock = createMockDbState({ failOnAuditInsert: true });

  await assert.rejects(
    () =>
      createProductionInitialAdmin(VALID_CREDS, {
        withTransactionFn: auditFailMock.withTransaction,
      }),
    (err) => {
      const safe = sanitizeErrorMessage(err);
      assert.equal(safe, "Unexpected setup failure (code=42P01).");
      assert.equal(safe.includes(DUMMY_PROD_HOST), false);
      assert.equal(safe.includes("mock_secret_pw"), false);
      return true;
    }
  );

  assert.ok(auditFailMock.state.txLog.some((q) => q.startsWith("INSERT INTO users")));
  assert.ok(auditFailMock.state.txLog.some((q) => q.startsWith("INSERT INTO security_audit_logs")));
  assert.ok(auditFailMock.state.txLog.includes("ROLLBACK"));
  assert.equal(auditFailMock.state.txLog.includes("COMMIT"), false);
  assert.equal(auditFailMock.state.users.length, 0);
  assert.equal(auditFailMock.state.auditLogs.length, 0);
});

test("pool cleanup failures never expose secrets or replace the original database error", async () => {
  const originalDbErr = new Error(`db failure ${DUMMY_PROD_URL}`);
  originalDbErr.code = "ECONNRESET";
  const teardownErr = new Error(`pool end failed ${DUMMY_PROD_URL} pw=${VALID_CREDS.password}`);

  let endCalls = 0;
  const failingPool = {
    async end() {
      endCalls += 1;
      throw teardownErr;
    },
  };

  await assert.rejects(
    () =>
      executeWithManagedPool(failingPool, async () => {
        throw originalDbErr;
      }),
    (err) => err === originalDbErr
  );
  assert.equal(endCalls, 1);

  const sanitized = sanitizeErrorMessage(originalDbErr);
  assert.equal(sanitized, "Unexpected setup failure (code=ECONNRESET).");
  assert.equal(sanitized.includes(DUMMY_PROD_HOST), false);
  assert.equal(sanitized.includes(VALID_CREDS.password), false);

  await assert.doesNotReject(() => closePoolSafely(failingPool));
  assert.equal(endCalls, 2);

  const res = await executeWithManagedPool(failingPool, async () => "ok");
  assert.equal(res, "ok");
  assert.equal(endCalls, 3);
});

test("actual readMaskedFromStream hides URL input, handles Backspace, pasted chunks, and Ctrl+C", async () => {
  // 1. Hidden URL input (maskChar: "") echoes neither URL characters nor asterisks
  const urlTty = createFakeTty();
  const urlPromise = readMaskedFromStream("URL: ", urlTty.input, urlTty.output, { maskChar: "" });
  urlTty.input.write("abc");
  urlTty.input.write("\u007f"); // Backspace removes 'c'
  urlTty.input.write("d\r");
  const typedUrl = await urlPromise;
  assert.equal(typedUrl, "abd");
  assert.equal(urlTty.getOutput(), "URL: \n");
  assert.equal(urlTty.input.isRaw, false);

  // 2. Pasted full URL with ANSI escape and trailing CRLF
  const pasteTty = createFakeTty();
  const pastePromise = readMaskedFromStream("URL: ", pasteTty.input, pasteTty.output, { maskChar: "" });
  pasteTty.input.write(`\x1b[A${DUMMY_PROD_URL}\r\n`);
  const pasted = await pastePromise;
  assert.equal(pasted, DUMMY_PROD_URL);
  assert.equal(pasteTty.getOutput(), "URL: \n");
  assert.equal(pasteTty.getOutput().includes(DUMMY_PROD_HOST), false);
  assert.equal(pasteTty.getOutput().includes("mock_secret_pw"), false);
  assert.equal(pasteTty.input.isRaw, false);

  // 3. Masked password/PIN input (maskChar: "*") with Backspace (\b)
  const pwTty = createFakeTty();
  const pwPromise = readMaskedFromStream("PIN: ", pwTty.input, pwTty.output, { maskChar: "*" });
  pwTty.input.write("12");
  pwTty.input.write("\b");
  pwTty.input.write("34\r");
  const pin = await pwPromise;
  assert.equal(pin, "134");
  assert.equal(pwTty.getOutput(), "PIN: **\b \b**\n");
  assert.equal(pwTty.getOutput().includes("1"), false);
  assert.equal(pwTty.getOutput().includes("3"), false);
  assert.equal(pwTty.input.isRaw, false);

  // 4. Ctrl+C cancels cleanly, restores raw mode, and leaks no partial secret
  const cancelTty = createFakeTty();
  const cancelPromise = readMaskedFromStream("URL: ", cancelTty.input, cancelTty.output, { maskChar: "" });
  cancelTty.input.write(DUMMY_PROD_URL.slice(0, 20));
  cancelTty.input.write("\u0003");
  await assert.rejects(() => cancelPromise, /cancelled/i);
  assert.equal(cancelTty.getOutput(), "URL: \n");
  assert.equal(cancelTty.input.isRaw, false);
});

test("timeout and retry constants match bounded policy", () => {
  assert.equal(POOL_CONNECTION_TIMEOUT_MS, 15000);
  assert.deepEqual(CONNECT_RETRY_DELAYS_MS, [300, 800]);
});

test("sanitizeErrorMessage safely unwraps WebSocket ErrorEvent and nested codes without leaking secrets", () => {
  class MockErrorEvent {
    constructor(error) {
      this.type = "error";
      this.error = error;
    }
  }
  Object.defineProperty(MockErrorEvent, "name", { value: "ErrorEvent" });

  // Bare ErrorEvent (no nested code)
  const bare = new MockErrorEvent(undefined);
  assert.equal(sanitizeErrorMessage(bare), "Database WebSocket connection failed (ErrorEvent).");
  assert.equal(isTransientConnectError(bare), true);

  // ErrorEvent with nested cause code + secret in message
  const nestedErr = new Error(`connect failed ${DUMMY_PROD_URL} pw=${VALID_CREDS.password}`);
  nestedErr.cause = Object.assign(new Error(`dns ${DUMMY_PROD_HOST}`), { code: "ENOTFOUND" });
  const nestedEvent = new MockErrorEvent(nestedErr);
  const nestedSafe = sanitizeErrorMessage(nestedEvent);
  assert.equal(nestedSafe, "Database WebSocket connection failed (ErrorEvent, code=ENOTFOUND).");
  assert.equal(nestedSafe.includes(DUMMY_PROD_HOST), false);
  assert.equal(nestedSafe.includes("mock_secret_pw"), false);
  assert.equal(nestedSafe.includes(VALID_CREDS.password), false);
  assert.equal(isTransientConnectError(nestedEvent), true);

  // sourceError.code works on non-ErrorEvent errors
  const neonLike = { sourceError: { code: "ECONNRESET", message: DUMMY_PROD_URL } };
  assert.equal(sanitizeErrorMessage(neonLike), "Unexpected setup failure (code=ECONNRESET).");
  assert.equal(isTransientConnectError(neonLike), true);

  // Malformed/secret-bearing code is ignored
  const badCodeEvent = new MockErrorEvent({ code: `pw=${VALID_CREDS.password}` });
  const badSafe = sanitizeErrorMessage(badCodeEvent);
  assert.equal(badSafe, "Database WebSocket connection failed (ErrorEvent).");
  assert.equal(badSafe.includes(VALID_CREDS.password), false);

  // Non-transient SQLSTATE inside ErrorEvent is not retried
  const authEvent = new MockErrorEvent({ code: "28P01" });
  assert.equal(isTransientConnectError(authEvent), false);
  assert.equal(
    sanitizeErrorMessage(authEvent),
    "Database WebSocket connection failed (ErrorEvent, code=28P01)."
  );
});

test("connectWithRetry retries transient ErrorEvent failures up to twice with bounded delays", async () => {
  const makeErrorEvent = () => ({ type: "error", constructor: { name: "ErrorEvent" } });

  // 1 transient failure followed by success
  let attempts1 = 0;
  const delays1 = [];
  const pool1 = {
    async connect() {
      attempts1 += 1;
      if (attempts1 === 1) throw makeErrorEvent();
      return { id: "client-1" };
    },
  };
  const c1 = await connectWithRetry(pool1, { sleepFn: async (ms) => delays1.push(ms) });
  assert.deepEqual(c1, { id: "client-1" });
  assert.equal(attempts1, 2);
  assert.deepEqual(delays1, [300]);

  // 2 transient failures followed by success
  let attempts2 = 0;
  const delays2 = [];
  const pool2 = {
    async connect() {
      attempts2 += 1;
      if (attempts2 <= 2) throw makeErrorEvent();
      return { id: "client-2" };
    },
  };
  const c2 = await connectWithRetry(pool2, { sleepFn: async (ms) => delays2.push(ms) });
  assert.deepEqual(c2, { id: "client-2" });
  assert.equal(attempts2, 3);
  assert.deepEqual(delays2, [300, 800]);

  // Permanent failure exhausts retries (1 initial + 2 retries = 3 attempts)
  let attempts3 = 0;
  const delays3 = [];
  const fatalEvent = makeErrorEvent();
  const pool3 = {
    async connect() {
      attempts3 += 1;
      throw fatalEvent;
    },
  };
  await assert.rejects(
    () => connectWithRetry(pool3, { sleepFn: async (ms) => delays3.push(ms) }),
    (err) => err === fatalEvent
  );
  assert.equal(attempts3, 3);
  assert.deepEqual(delays3, [300, 800]);

  // Non-transient error does not retry
  let attempts4 = 0;
  const delays4 = [];
  const authErr = Object.assign(new Error("bad auth"), { code: "28P01" });
  const pool4 = {
    async connect() {
      attempts4 += 1;
      throw authErr;
    },
  };
  await assert.rejects(
    () => connectWithRetry(pool4, { sleepFn: async (ms) => delays4.push(ms) }),
    (err) => err === authErr
  );
  assert.equal(attempts4, 1);
  assert.deepEqual(delays4, []);
});

test("runWithTransaction never retries after BEGIN and rolls back on transient mid-transaction failure", async () => {
  let connectCalls = 0;
  const events = [];
  let releaseArg;
  const midTxEvent = { type: "error", constructor: { name: "ErrorEvent" } };

  const pool = {
    async connect() {
      connectCalls += 1;
      return {
        async query(sql) {
          events.push(sql);
          if (sql === "INSERT") throw midTxEvent;
        },
        release(arg) {
          releaseArg = arg;
          events.push("RELEASE");
        },
      };
    },
  };

  await assert.rejects(
    () =>
      runWithTransaction(
        pool,
        async (client) => {
          await client.query("INSERT");
        },
        { sleepFn: async () => {} }
      ),
    (err) => err === midTxEvent
  );

  assert.equal(connectCalls, 1);
  assert.deepEqual(events, ["BEGIN", "INSERT", "ROLLBACK", "RELEASE"]);
  assert.equal(releaseArg, midTxEvent);
});

test("collectInteractiveInputs converts readMaskedFromStream cancellation and TTY errors into SafeSetupError", async () => {
  // Cancellation via actual readMaskedFromStream Ctrl+C
  const cancelTty = createFakeTty();
  const promptPromise = collectInteractiveInputs({
    input: cancelTty.input,
    output: cancelTty.output,
    urlValidationOptions: TEST_URL_OPTS,
  });
  setImmediate(() => {
    cancelTty.input.write("partial-secret");
    cancelTty.input.write("\u0003");
  });
  await assert.rejects(
    () => promptPromise,
    (err) => err instanceof SafeSetupError && err.message === "Input cancelled by user."
  );
  assert.equal(cancelTty.getOutput().includes("partial-secret"), false);
  assert.equal(cancelTty.input.isRaw, false);

  // Non-TTY error converted to SafeSetupError
  const nonTtyIn = createFakeTty().input;
  nonTtyIn.isTTY = false;
  const nonTtyOut = createFakeTty().output;
  await assert.rejects(
    () =>
      collectInteractiveInputs({
        input: nonTtyIn,
        output: nonTtyOut,
        urlValidationOptions: TEST_URL_OPTS,
      }),
    (err) =>
      err instanceof SafeSetupError &&
      err.message === "Interactive TTY terminal is required for masked credential entry."
  );

  // Underlying TTY error thrown inside readMaskedFn converted to SafeSetupError
  const fakeTty = createFakeTty();
  await assert.rejects(
    () =>
      collectInteractiveInputs({
        input: fakeTty.input,
        output: fakeTty.output,
        urlValidationOptions: TEST_URL_OPTS,
        readMaskedFn: async () => {
          throw new Error("Interactive TTY lost");
        },
      }),
    (err) =>
      err instanceof SafeSetupError &&
      err.message === "Interactive TTY terminal is required for masked credential entry."
  );
});

test("create-prod-admin.js never assigns process.env.DATABASE_URL or writes files or embeds hostnames", () => {
  const src = fs.readFileSync(SCRIPT_PATH, "utf8");
  assert.equal(/process\.env\.DATABASE_URL\s*=/.test(src), false);
  assert.equal(/writeFile/.test(src), false);
  assert.equal(/\.env\.local/.test(src), false);
  assert.equal(
    /ep-morning|ep-square|-pooler\.c-\d+/.test(src),
    false
  );
});
