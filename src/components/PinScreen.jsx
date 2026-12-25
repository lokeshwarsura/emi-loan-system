import { useCallback, useEffect, useRef, useState } from "react";
import { PIN_LENGTH, verifyPin } from "../utils/pinAccess";
import {
  AlertDotIcon,
  BackspaceIcon,
  BrandMark,
  LockIcon,
  MoonIcon,
  SunIcon,
} from "./Icons";

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 15;
const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export default function PinScreen({ darkMode, onToggleTheme, onUnlock }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const submittingRef = useRef(false);
  const pinRef = useRef("");
  const autoSubmitTimerRef = useRef(null);

  const isLocked = cooldownLeft > 0;

  useEffect(() => {
    return () => {
      if (autoSubmitTimerRef.current) {
        window.clearTimeout(autoSubmitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const attemptUnlock = useCallback(
    async (candidate) => {
      if (submittingRef.current || isLocked) return;
      if (candidate.length !== PIN_LENGTH) {
        setError(`Please enter all ${PIN_LENGTH} digits.`);
        return;
      }

      submittingRef.current = true;
      setVerifying(true);
      setError("");

      try {
        const ok = await verifyPin(candidate);
        if (ok) {
          pinRef.current = "";
          setPin("");
          setFailedAttempts(0);
          onUnlock();
          return;
        }

        const nextAttempts = failedAttempts + 1;
        pinRef.current = "";
        setPin("");
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          setFailedAttempts(0);
          setCooldownLeft(COOLDOWN_SECONDS);
          setError(
            `Too many incorrect attempts. Please wait ${COOLDOWN_SECONDS} seconds.`
          );
        } else {
          setFailedAttempts(nextAttempts);
          setError("Incorrect PIN. Please try again.");
        }
      } finally {
        submittingRef.current = false;
        setVerifying(false);
      }
    },
    [failedAttempts, isLocked, onUnlock]
  );

  const appendDigit = useCallback(
    (digit) => {
      if (isLocked || submittingRef.current) return;
      if (pinRef.current.length >= PIN_LENGTH) return;
      setError("");
      const next = `${pinRef.current}${digit}`;
      pinRef.current = next;
      setPin(next);
      if (next.length === PIN_LENGTH) {
        if (autoSubmitTimerRef.current) {
          window.clearTimeout(autoSubmitTimerRef.current);
        }
        // Brief delay lets the 4th filled indicator render before verification
        autoSubmitTimerRef.current = window.setTimeout(() => {
          autoSubmitTimerRef.current = null;
          attemptUnlock(next);
        }, 90);
      }
    },
    [attemptUnlock, isLocked]
  );

  const handleBackspace = useCallback(() => {
    if (isLocked || submittingRef.current) return;
    if (autoSubmitTimerRef.current) {
      window.clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    setError("");
    const next = pinRef.current.slice(0, -1);
    pinRef.current = next;
    setPin(next);
  }, [isLocked]);

  const handleClear = useCallback(() => {
    if (isLocked || submittingRef.current) return;
    if (autoSubmitTimerRef.current) {
      window.clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    setError("");
    pinRef.current = "";
    setPin("");
  }, [isLocked]);

  // Full physical keyboard support (0–9, Backspace, Escape, Enter)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleClear();
      } else if (e.key === "Enter") {
        e.preventDefault();
        attemptUnlock(pin);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appendDigit, attemptUnlock, handleBackspace, handleClear, pin]);

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6">
      {/* Minimal Top Bar with Theme Toggle */}
      <div className="w-full max-w-[1400px] mx-auto flex items-center justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          title={darkMode ? "Light mode" : "Dark mode"}
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line bg-surface hover:bg-soft-blue/70 text-ink-secondary hover:text-ink transition-colors"
        >
          {darkMode ? (
            <SunIcon className="w-3.5 h-3.5" />
          ) : (
            <MoonIcon className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Centered Minimalist Glassmorphic PIN Card */}
      <main className="w-full flex items-center justify-center py-6">
        <section
          aria-labelledby="pin-heading"
          className="animate-fade-up w-full max-w-[390px] rounded-2xl glass-card overflow-hidden"
        >
          <div className="h-[3px] w-full bg-powder-blue" aria-hidden="true" />

          <div className="px-7 pt-8 pb-7">
            {/* Brand Identity */}
            <div className="flex flex-col items-center text-center mb-6">
              <BrandMark className="w-11 h-11 mb-3.5" />
              <p className="font-heading text-[18px] font-semibold text-ink leading-tight">
                Meridian Ledger
              </p>
              <p className="text-[10px] font-semibold tracking-[0.2em] text-ink-muted uppercase mt-1">
                PRIVATE LOAN MANAGEMENT
              </p>
            </div>

            <div className="text-center mb-6">
              <h1
                id="pin-heading"
                className="font-heading text-[22px] font-semibold text-ink leading-snug"
              >
                Welcome Back
              </h1>
              <p className="text-[13px] text-ink-muted mt-1">
                Enter your PIN to access your account.
              </p>
            </div>

            {/* Four Masked PIN Indicators */}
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
                        ? "border-deep-blue bg-deep-blue scale-105"
                        : "border-line-strong bg-surface"
                    }`}
                    aria-hidden="true"
                  />
                );
              })}
            </div>

            {/* Fixed-Height Error Feedback Slot (prevents keypad jump) */}
            <div className="min-h-[38px] mb-4 flex items-center justify-center">
              {error ? (
                <div
                  role="alert"
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-crimson-soft border border-crimson-line px-3 py-2 text-xs font-medium text-crimson text-center"
                >
                  <AlertDotIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : isLocked ? (
                <span className="num text-xs font-medium text-ink-muted">
                  Access paused · {cooldownLeft}s remaining
                </span>
              ) : verifying ? (
                <span className="text-xs font-medium text-ink-muted">
                  Unlocking…
                </span>
              ) : null}
            </div>

            {/* Numeric Keypad (0–9, Clear, Backspace) */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              {KEYPAD_DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={isLocked || verifying}
                  onClick={() => appendDigit(digit)}
                  className="num h-12 rounded-xl border border-line bg-surface hover:bg-soft-blue/70 hover:border-powder-blue active:bg-powder-blue/80 text-[18px] font-semibold text-ink transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                disabled={isLocked || verifying || pin.length === 0}
                onClick={handleClear}
                aria-label="Clear PIN"
                className="h-12 rounded-xl border border-transparent hover:border-line hover:bg-surface-alt text-xs font-semibold text-ink-muted hover:text-ink transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
              >
                Clear
              </button>

              <button
                type="button"
                disabled={isLocked || verifying}
                onClick={() => appendDigit("0")}
                className="num h-12 rounded-xl border border-line bg-surface hover:bg-soft-blue/70 hover:border-powder-blue active:bg-powder-blue/80 text-[18px] font-semibold text-ink transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                0
              </button>

              <button
                type="button"
                disabled={isLocked || verifying || pin.length === 0}
                onClick={handleBackspace}
                aria-label="Backspace"
                title="Backspace"
                className="h-12 rounded-xl border border-transparent hover:border-line hover:bg-surface-alt text-ink-secondary hover:text-ink flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <BackspaceIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Unlock Button */}
            <button
              type="button"
              disabled={isLocked || verifying || pin.length !== PIN_LENGTH}
              onClick={() => attemptUnlock(pin)}
              className="h-11 w-full rounded-xl bg-soft-blue text-ink border border-powder-blue hover:bg-powder-blue font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <LockIcon className="w-3.5 h-3.5" />
              <span>
                {verifying
                  ? "Verifying..."
                  : isLocked
                  ? `Try again in ${cooldownLeft}s`
                  : "Unlock"}
              </span>
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full max-w-[1400px] mx-auto text-center text-xs text-ink-muted">
        Meridian Ledger · Precision Reducing-Balance EMI Servicing
      </footer>
    </div>
  );
}
