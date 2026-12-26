import { useCallback, useEffect, useRef, useState } from "react";
import {
  loginWithPassword,
  logoutSession,
  verifyLoginPin,
  verifyLoginTotp,
} from "../utils/authApi";
import {
  AlertDotIcon,
  BackspaceIcon,
  BrandMark,
  LockIcon,
  MoonIcon,
  SunIcon,
} from "./Icons";

const PIN_LENGTH = 4;
const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

const stageToStep = (stage) => {
  if (stage === "pin_pending") return "pin";
  if (stage === "totp_pending") return "totp";
  return "credentials";
};

export default function LoginScreen({
  initialStage = null,
  initialNotice = "",
  darkMode,
  onToggleTheme,
  onAuthenticated,
}) {
  const [step, setStep] = useState(() => stageToStep(initialStage));
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  const pinRef = useRef("");
  const identifierRef = useRef(null);
  const totpRef = useRef(null);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const t = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownLeft]);

  useEffect(() => {
    if (step === "credentials" && identifierRef.current) {
      identifierRef.current.focus();
    } else if (step === "totp" && totpRef.current) {
      totpRef.current.focus();
    }
  }, [step]);

  const isCooldown = cooldownLeft > 0;

  const applyRateLimit = (res) => {
    if (res.status === 429 && Number(res.data?.retryAfterSeconds) > 0) {
      setCooldownLeft(Number(res.data.retryAfterSeconds));
    }
  };

  const resetToCredentials = async () => {
    setSubmitting(true);
    try {
      await logoutSession();
    } finally {
      pinRef.current = "";
      setPin("");
      setTotpCode("");
      setPassword("");
      setError("");
      setNotice("");
      setStep("credentials");
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (submitting || isCooldown) return;
    if (!identifier.trim() || !password) {
      setError("Enter your username or email and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const res = await loginWithPassword(identifier.trim(), password);
      setPassword("");
      if (!res.ok) {
        applyRateLimit(res);
        setError(res.data?.error || "Invalid credentials.");
        return;
      }
      pinRef.current = "";
      setPin("");
      setStep("pin");
    } finally {
      setSubmitting(false);
    }
  };

  const submitPin = useCallback(
    async (candidate) => {
      if (submitting || isCooldown) return;
      if (!/^\d{4}$/.test(candidate)) {
        setError("Enter all 4 digits of your PIN.");
        return;
      }
      setSubmitting(true);
      setError("");
      try {
        const res = await verifyLoginPin(candidate);
        pinRef.current = "";
        setPin("");
        if (!res.ok) {
          applyRateLimit(res);
          setError(res.data?.error || "Incorrect PIN. Please try again.");
          if (res.status === 401 && /session expired/i.test(res.data?.error || "")) {
            setStep("credentials");
          } else if (res.status === 429) {
            setStep("credentials");
          }
          return;
        }
        if (res.data?.nextStep === "totp") {
          setTotpCode("");
          setStep("totp");
          return;
        }
        onAuthenticated(res.data);
      } finally {
        setSubmitting(false);
      }
    },
    [isCooldown, onAuthenticated, submitting]
  );

  const appendPinDigit = useCallback(
    (digit) => {
      if (submitting || isCooldown || pinRef.current.length >= PIN_LENGTH) return;
      setError("");
      const next = `${pinRef.current}${digit}`;
      pinRef.current = next;
      setPin(next);
      if (next.length === PIN_LENGTH) {
        window.setTimeout(() => submitPin(next), 80);
      }
    },
    [isCooldown, submitPin, submitting]
  );

  const handlePinBackspace = useCallback(() => {
    if (submitting || isCooldown) return;
    setError("");
    const next = pinRef.current.slice(0, -1);
    pinRef.current = next;
    setPin(next);
  }, [isCooldown, submitting]);

  const handlePinClear = useCallback(() => {
    if (submitting || isCooldown) return;
    setError("");
    pinRef.current = "";
    setPin("");
  }, [isCooldown, submitting]);

  // Keyboard support only while on the PIN step
  useEffect(() => {
    if (step !== "pin") return;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendPinDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handlePinBackspace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handlePinClear();
      } else if (e.key === "Enter") {
        e.preventDefault();
        submitPin(pinRef.current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appendPinDigit, handlePinBackspace, handlePinClear, step, submitPin]);

  const handleTotpSubmit = async (e) => {
    e.preventDefault();
    if (submitting || isCooldown) return;
    const trimmed = totpCode.trim();
    if (!trimmed) {
      setError("Enter your 6-digit authenticator code or recovery code.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await verifyLoginTotp(trimmed);
      setTotpCode("");
      if (!res.ok) {
        applyRateLimit(res);
        setError(res.data?.error || "Invalid verification code.");
        if (res.status === 429 || /session expired/i.test(res.data?.error || "")) {
          setStep("credentials");
        }
        return;
      }
      onAuthenticated(res.data);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-canvas">
      {/* Subtle Royal Blue & Deep Indigo Top Accent Bar */}
      <div className="w-full royal-header">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark variant="light" className="w-7 h-7 shrink-0" />
            <span className="font-heading font-semibold text-white text-sm sm:text-[15px] leading-none truncate">
              Loan Outstanding Statement
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            title={darkMode ? "Light mode" : "Dark mode"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-colors"
          >
            {darkMode ? <SunIcon className="w-3.5 h-3.5" /> : <MoonIcon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Centered Multi-Factor Authentication Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <section
          aria-labelledby="auth-heading"
          className="animate-fade-up w-full max-w-[410px] rounded-2xl bg-surface border border-line shadow-ledger-lg overflow-hidden"
        >
          <div className="h-[3px] w-full bg-gold" aria-hidden="true" />

          <div className="px-7 pt-7 pb-7">
            {/* Step Progress Indicator */}
            <div className="flex items-center justify-center gap-2 mb-5">
              {["credentials", "pin", ...(step === "totp" ? ["totp"] : [])].map((s, idx) => {
                const active = s === step;
                const done =
                  (s === "credentials" && (step === "pin" || step === "totp")) ||
                  (s === "pin" && step === "totp");
                return (
                  <div key={s} className="flex items-center gap-2">
                    {idx > 0 && (
                      <span
                        className={`h-px w-6 ${done || active ? "bg-royal" : "bg-line-strong"}`}
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        active
                          ? "bg-soft-blue border-royal/40 text-indigo"
                          : done
                          ? "bg-paid-soft border-paid-line text-paid"
                          : "bg-surface-subtle border-line text-ink-muted"
                      }`}
                    >
                      {s === "credentials" ? "1. Account" : s === "pin" ? "2. PIN" : "3. 2FA"}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-soft-blue border border-powder-blue text-indigo mb-3">
                <LockIcon className="w-4 h-4" />
              </div>
              <h1 id="auth-heading" className="font-heading text-[22px] font-semibold text-indigo leading-snug">
                {step === "credentials"
                  ? "Sign In"
                  : step === "pin"
                  ? "Verify Security PIN"
                  : "Two-Factor Verification"}
              </h1>
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                {step === "credentials"
                  ? "Authorized access only. Enter your credentials to continue."
                  : step === "pin"
                  ? "Enter your 4-digit security PIN to complete verification."
                  : "Enter the 6-digit code from your authenticator app or a recovery code."}
              </p>
            </div>

            {notice && !error && (
              <div
                role="status"
                className="mb-4 rounded-lg bg-soft-blue border border-powder-blue px-3 py-2 text-xs font-medium text-indigo text-center"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-center justify-center gap-1.5 rounded-lg bg-crimson-soft border border-crimson-line px-3 py-2 text-xs font-medium text-crimson text-center"
              >
                <AlertDotIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {isCooldown && (
              <p className="mb-4 text-center num text-xs font-medium text-ink-muted">
                Please wait {cooldownLeft}s before trying again.
              </p>
            )}

            {/* Step 1: Username/Email + Password */}
            {step === "credentials" && (
              <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Username or email
                  </label>
                  <input
                    ref={identifierRef}
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    disabled={submitting || isCooldown}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (error) setError("");
                    }}
                    placeholder="Enter username or email"
                    className="field-control w-full rounded-lg px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      disabled={submitting || isCooldown}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError("");
                      }}
                      placeholder="Enter password"
                      className="field-control w-full rounded-lg pl-3.5 pr-16 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-royal hover:text-indigo transition-colors"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || isCooldown}
                  className="h-11 w-full rounded-xl bg-royal hover:bg-royal-hover text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {submitting ? "Verifying..." : "Continue"}
                </button>

                <p className="pt-1 text-center text-[11px] text-ink-muted">
                  Accounts are provisioned by the administrator. Public registration is disabled.
                </p>
              </form>
            )}

            {/* Step 2: 4-Digit Masked PIN */}
            {step === "pin" && (
              <div>
                <div
                  role="group"
                  aria-label={`PIN entry, ${pin.length} of ${PIN_LENGTH} digits entered`}
                  className="flex items-center justify-center gap-4 mb-5"
                >
                  {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                    const filled = index < pin.length;
                    return (
                      <span
                        key={index}
                        className={`w-4 h-4 rounded-full border transition-all duration-150 ${
                          error
                            ? "border-crimson bg-crimson-soft"
                            : filled
                            ? "border-indigo bg-indigo scale-105"
                            : "border-line-strong bg-surface"
                        }`}
                        aria-hidden="true"
                      />
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2.5 mb-5">
                  {KEYPAD_DIGITS.map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={submitting || isCooldown}
                      onClick={() => appendPinDigit(digit)}
                      className="num h-12 rounded-xl border border-line bg-surface hover:bg-soft-blue hover:border-powder-blue text-[18px] font-semibold text-ink transition-colors disabled:opacity-45"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={submitting || isCooldown || pin.length === 0}
                    onClick={handlePinClear}
                    className="h-12 rounded-xl border border-transparent hover:border-line hover:bg-surface-alt text-xs font-semibold text-ink-muted hover:text-ink transition-colors disabled:opacity-35"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={submitting || isCooldown}
                    onClick={() => appendPinDigit("0")}
                    className="num h-12 rounded-xl border border-line bg-surface hover:bg-soft-blue hover:border-powder-blue text-[18px] font-semibold text-ink transition-colors disabled:opacity-45"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={submitting || isCooldown || pin.length === 0}
                    onClick={handlePinBackspace}
                    aria-label="Backspace"
                    className="h-12 rounded-xl border border-transparent hover:border-line hover:bg-surface-alt text-ink-secondary hover:text-ink flex items-center justify-center transition-colors disabled:opacity-35"
                  >
                    <BackspaceIcon className="w-5 h-5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={submitting || isCooldown || pin.length !== PIN_LENGTH}
                  onClick={() => submitPin(pin)}
                  className="h-11 w-full rounded-xl bg-royal hover:bg-royal-hover text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-45"
                >
                  {submitting ? "Verifying PIN..." : "Verify PIN"}
                </button>

                <button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={submitting}
                  className="mt-3 w-full text-center text-xs font-medium text-ink-muted hover:text-indigo transition-colors"
                >
                  Back to sign in
                </button>
              </div>
            )}

            {/* Step 3: Optional TOTP / Recovery Code */}
            {step === "totp" && (
              <form onSubmit={handleTotpSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-totp" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Authenticator or recovery code
                  </label>
                  <input
                    ref={totpRef}
                    id="login-totp"
                    type="text"
                    inputMode="text"
                    autoComplete="one-time-code"
                    value={totpCode}
                    disabled={submitting || isCooldown}
                    onChange={(e) => {
                      setTotpCode(e.target.value);
                      if (error) setError("");
                    }}
                    placeholder="123456 or XXXXX-XXXXX"
                    className="field-control num w-full rounded-lg px-3.5 text-center text-base font-semibold tracking-widest"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || isCooldown}
                  className="h-11 w-full rounded-xl bg-royal hover:bg-royal-hover text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-45"
                >
                  {submitting ? "Verifying..." : "Verify & Unlock"}
                </button>

                <button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={submitting}
                  className="w-full text-center text-xs font-medium text-ink-muted hover:text-indigo transition-colors"
                >
                  Cancel and sign in again
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="w-full max-w-[1400px] mx-auto px-4 py-4 text-center text-xs text-ink-muted">
        Loan Outstanding Statement · Protected by server-enforced multi-factor authentication
      </footer>
    </div>
  );
}
