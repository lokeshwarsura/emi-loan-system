export const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PIN_PATTERN = /^\d{4}$/;
export const TOTP_PATTERN = /^\d{6}$/;

export function normalizeUsername(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function validatePasswordStrength(password) {
  const pw = String(password ?? "");
  if (pw.length < 12) {
    return { ok: false, error: "Password must be at least 12 characters long." };
  }
  if (pw.length > 128) {
    return { ok: false, error: "Password must be 128 characters or fewer." };
  }
  // Passphrases of 16+ characters pass without rigid symbol rules; 12–15 chars need complexity
  if (pw.length < 16) {
    const classes = [
      /[a-z]/.test(pw),
      /[A-Z]/.test(pw),
      /\d/.test(pw),
      /[^A-Za-z0-9]/.test(pw),
    ].filter(Boolean).length;
    if (classes < 3) {
      return {
        ok: false,
        error:
          "Use at least 3 character types (uppercase, lowercase, number, symbol), or a 16+ character passphrase.",
      };
    }
  }
  return { ok: true };
}

export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(value ?? "")
  );
}
