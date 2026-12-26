import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { getConfig } from "./config.js";

// @node-rs/argon2 numeric Algorithm.Argon2id = 2
const ARGON2_ID_OPTIONS = {
  algorithm: 2,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

let cachedDummyHashPromise = null;

export async function hashSecret(plain) {
  return argon2Hash(String(plain), ARGON2_ID_OPTIONS);
}

export async function verifySecret(storedHash, candidate) {
  if (!storedHash || typeof storedHash !== "string") return false;
  try {
    return await argon2Verify(storedHash, String(candidate ?? ""), ARGON2_ID_OPTIONS);
  } catch {
    return false;
  }
}

// Constant-effort verification for nonexistent usernames to blunt enumeration timing
export async function verifyAgainstDummy(candidate) {
  if (!cachedDummyHashPromise) {
    cachedDummyHashPromise = hashSecret(crypto.randomBytes(24).toString("hex"));
  }
  const dummyHash = await cachedDummyHashPromise;
  await verifySecret(dummyHash, String(candidate ?? ""));
  return false;
}

export function randomTokenHex(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString("hex");
}

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value ?? "")).digest("hex");
}

export function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a ?? ""), "utf8");
  const bufB = Buffer.from(String(b ?? ""), "utf8");
  if (bufA.length !== bufB.length) {
    // Compare bufA against itself to avoid short-circuiting early without lying on result
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- AES-256-GCM Field Encryption (for TOTP secrets at rest) ---
const getEncryptionKey = () => {
  const { dataEncryptionKey } = getConfig();
  if (!dataEncryptionKey) {
    const err = new Error("DATA_ENCRYPTION_KEY is not configured.");
    err.code = "ENCRYPTION_KEY_MISSING";
    throw err;
  }
  const key = Buffer.from(dataEncryptionKey, "base64");
  if (key.length !== 32) {
    const err = new Error("DATA_ENCRYPTION_KEY must decode to exactly 32 bytes.");
    err.code = "ENCRYPTION_KEY_INVALID";
    throw err;
  }
  return key;
};

export function encryptField(plaintext) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptField(envelope) {
  if (!envelope || typeof envelope !== "string") return "";
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted field format.");
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const ciphertext = Buffer.from(parts[3], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

// --- RFC 6238 TOTP (built-in Node crypto, zero external TOTP dependencies) ---
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input) {
  const cleaned = String(input ?? "")
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20)); // 160-bit secret per RFC 4226
}

export function buildOtpAuthUri({ secret, accountName, issuer = "Loan Outstanding Statement" }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpAtCounter(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, "0");
}

export function verifyTotpCode(secretBase32, code, { window = 1, nowMs = Date.now() } = {}) {
  const candidate = String(code ?? "").trim();
  if (!/^\d{6}$/.test(candidate)) return false;
  const counter = Math.floor(nowMs / 1000 / 30);
  let matched = false;
  for (let delta = -window; delta <= window; delta++) {
    const expected = computeTotpAtCounter(secretBase32, counter + delta);
    if (timingSafeEqualStr(candidate, expected)) {
      matched = true;
    }
  }
  return matched;
}

export function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5, 10)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code) {
  return String(code ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}
