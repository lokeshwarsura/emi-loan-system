import { useEffect, useState } from "react";
import { saveSession, verifyCredentials } from "../utils/auth";
import {
  AlertDotIcon,
  BrandMark,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MoonIcon,
  SunIcon,
} from "./Icons";

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 15;

export default function LoginScreen({
  darkMode,
  onToggleTheme,
  onAuthenticated,
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cooldownLeft > 0 || submitting) return;

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError("Please enter both username and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const result = await verifyCredentials(trimmedUser, password);
      if (result.valid) {
        const session = saveSession(result.username, remember);
        setFailedAttempts(0);
        setPassword("");
        onAuthenticated(session);
        return;
      }

      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        setCooldownLeft(COOLDOWN_SECONDS);
        setFailedAttempts(0);
        setError(
          `Too many invalid attempts. Please wait ${COOLDOWN_SECONDS} seconds and try again.`
        );
      } else {
        setError("Invalid username or password.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isLocked = cooldownLeft > 0;

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6">
      {/* Subtle Top Utility Bar */}
      <div className="w-full max-w-[1400px] mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-7 h-7 shrink-0" />
          <span className="font-heading font-semibold text-ink text-[15px] leading-none whitespace-nowrap">
            Meridian Ledger
          </span>
        </div>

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

      {/* Centered Private-Banking Sign-In Card */}
      <main className="w-full flex items-center justify-center py-10">
        <section
          aria-labelledby="login-heading"
          className="animate-fade-up w-full max-w-[420px] rounded-2xl glass-card overflow-hidden"
        >
          <div className="h-[3px] w-full bg-powder-blue" aria-hidden="true" />

          <div className="p-7 sm:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-soft-blue border border-powder-blue flex items-center justify-center text-deep-blue shrink-0">
                <LockIcon className="w-4 h-4" />
              </div>
              <div>
                <h1
                  id="login-heading"
                  className="font-heading text-xl font-semibold text-ink leading-tight"
                >
                  Sign in
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  EMI Servicing · Private Access
                </p>
              </div>
            </div>

            <p className="text-[13px] text-ink-secondary leading-relaxed mb-6">
              Enter your account credentials to access loan servicing schedules, policies, and statement exports.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={username}
                  disabled={isLocked || submitting}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Enter username"
                  className="field-control w-full rounded-lg px-3.5 text-sm placeholder:text-ink-muted disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    disabled={isLocked || submitting}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError("");
                    }}
                    placeholder="Enter password"
                    className="field-control w-full rounded-lg pl-3.5 pr-10 text-sm placeholder:text-ink-muted disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 w-10 flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
                  >
                    {showPassword ? (
                      <EyeOffIcon className="w-4 h-4" />
                    ) : (
                      <EyeIcon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none w-fit">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-line-strong text-deep-blue focus:ring-sky-primary/30"
                />
                <span className="text-xs text-ink-secondary">
                  Keep me signed in on this device (12 hours)
                </span>
              </label>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg bg-crimson-soft border border-crimson-line px-3 py-2.5 text-xs font-medium text-crimson"
                >
                  <AlertDotIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isLocked || submitting}
                className="mt-2 h-11 w-full rounded-lg bg-soft-blue text-ink border border-powder-blue hover:bg-powder-blue font-semibold text-sm transition-colors disabled:opacity-55 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting
                  ? "Verifying..."
                  : isLocked
                  ? `Try again in ${cooldownLeft}s`
                  : "Sign in"}
              </button>
            </form>
          </div>

          <div className="px-7 sm:px-8 py-3.5 bg-surface-subtle border-t border-line flex items-center justify-between text-[11px] text-ink-muted">
            <span>Protected workspace</span>
            <span>Client-side session gate</span>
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
