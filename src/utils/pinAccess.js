/**
 * Meridian Ledger — Client-Side PIN Access Gate (Personal-Use Convenience)
 * -------------------------------------------------------------------------
 * NOTE: Client-side verification is a personal-use convenience gate only.
 * It does NOT prevent browser DevTools bypass, source inspection, or direct
 * access to client-side data. Do not treat this as production authentication.
 *
 * Local Configuration:
 *   Set VITE_ACCESS_PIN_HASH in a local .env file to override the default
 *   verifier hash using SHA-256 of `${PIN_SALT}${pin}`.
 *   Set VITE_INACTIVITY_TIMEOUT_MS to customize auto-lock duration (0 disables).
 */

export const PIN_LENGTH = 4;

const PIN_SALT = "ml-pin::v1::3a9f62c1::";
const PIN_HASH_STORAGE_KEY = "los-access-pin-hash";
const DEFAULT_PIN_HASH =
  "6e30ed81a80c78a58eb195402051d04aae44ba7d4c0efc2e460ca238f5a9d206";
const HASH_HEX_PATTERN = /^[0-9a-f]{64}$/i;

// Optional inactivity auto-lock (defaults to 15 minutes; set 0 to disable)
const DEFAULT_INACTIVITY_MS = 15 * 60 * 1000;

export const getInactivityTimeoutMs = () => {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.VITE_INACTIVITY_TIMEOUT_MS
      : undefined;
  if (raw === undefined || raw === "") return DEFAULT_INACTIVITY_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_INACTIVITY_MS;
};

const readPersistedPinHash = () => {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(PIN_HASH_STORAGE_KEY);
    if (typeof stored === "string" && HASH_HEX_PATTERN.test(stored.trim())) {
      return stored.trim().toLowerCase();
    }
  } catch {
    // ignore storage read errors
  }
  return null;
};

const getExpectedPinHash = () => {
  // Priority: 1) User-changed persisted hash  2) .env override  3) Default hash
  const persisted = readPersistedPinHash();
  if (persisted) return persisted;

  const override =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.VITE_ACCESS_PIN_HASH
      : undefined;
  if (typeof override === "string" && HASH_HEX_PATTERN.test(override.trim())) {
    return override.trim().toLowerCase();
  }
  return DEFAULT_PIN_HASH;
};

// Pure-JS SHA-256 fallback for plain HTTP LAN previews without crypto.subtle
const sha256Fallback = (input) => {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (v, n) => (v >>> n) | (v << (32 - n));

  const bitLen = bytes.length * 8;
  const padLen = (bytes.length + 9 + 63) & ~63;
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < padLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, "0"))
    .join("");
};

export const sha256Hex = async (text) => {
  if (globalThis.crypto?.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return sha256Fallback(text);
};

const timingSafeEqualHex = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

/**
 * Verifies a 4-digit numeric PIN against the active salted SHA-256 digest
 * (persisted user-changed hash, VITE_ACCESS_PIN_HASH override, or default).
 * Never persists the plaintext PIN or unlocked state.
 */
export const verifyPin = async (pin) => {
  const value = String(pin ?? "");
  if (!/^\d{4}$/.test(value)) return false;
  const candidate = await sha256Hex(`${PIN_SALT}${value}`);
  return timingSafeEqualHex(candidate, getExpectedPinHash());
};

/**
 * Validates and persists a new salted SHA-256 PIN hash in localStorage.
 * Does not change unlocked state and never logs or returns raw PIN values.
 */
export const changePin = async (currentPin, newPin, confirmPin) => {
  const cur = String(currentPin ?? "");
  const next = String(newPin ?? "");
  const confirm = String(confirmPin ?? "");

  if (!/^\d{4}$/.test(cur)) {
    return {
      ok: false,
      field: "current",
      error: "Current PIN must be exactly 4 numeric digits.",
    };
  }

  const currentValid = await verifyPin(cur);
  if (!currentValid) {
    return {
      ok: false,
      field: "current",
      error: "Current PIN is incorrect.",
    };
  }

  if (!/^\d{4}$/.test(next)) {
    return {
      ok: false,
      field: "new",
      error: "New PIN must be exactly 4 numeric digits.",
    };
  }

  if (next !== confirm) {
    return {
      ok: false,
      field: "confirm",
      error: "New PIN and Confirm New PIN do not match.",
    };
  }

  const nextHash = await sha256Hex(`${PIN_SALT}${next}`);
  if (next === cur || timingSafeEqualHex(nextHash, getExpectedPinHash())) {
    return {
      ok: false,
      field: "new",
      error: "New PIN must be different from the current PIN.",
    };
  }

  if (typeof window === "undefined") {
    return {
      ok: false,
      field: "form",
      error: "Browser storage is unavailable. PIN could not be saved.",
    };
  }

  try {
    window.localStorage.setItem(PIN_HASH_STORAGE_KEY, nextHash);
  } catch {
    return {
      ok: false,
      field: "form",
      error: "Unable to save the new PIN in browser storage.",
    };
  }

  return { ok: true };
};
