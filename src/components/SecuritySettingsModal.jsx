import { useCallback, useEffect, useState } from "react";
import {
  adminCreateUser,
  adminFetchAuditLogs,
  adminListUsers,
  adminUpdateUser,
  changeAccountPassword,
  changeAccountPin,
  disableTotp,
  enableTotp,
  listActiveSessions,
  revokeAllSessions,
  revokeSessionById,
  startTotpSetup,
} from "../utils/authApi";
import { AlertDotIcon, LockIcon, XIcon } from "./Icons";

const formatTimestamp = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const sanitizeDigits = (val, max) => String(val ?? "").replace(/\D/g, "").slice(0, max);

export default function SecuritySettingsModal({
  user,
  onClose,
  onLogout,
  onRequireReauth,
  onUserUpdated,
}) {
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState("credentials");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Change Password
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");

  // Change PIN
  const [pinCurrentPw, setPinCurrentPw] = useState("");
  const [pinCurrent, setPinCurrent] = useState("");
  const [pinNew, setPinNew] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");

  // TOTP 2FA
  const [totpPassword, setTotpPassword] = useState("");
  const [totpSetupData, setTotpSetupData] = useState(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [disablePw, setDisablePw] = useState("");
  const [disableCode, setDisableCode] = useState("");

  // Sessions
  const [sessions, setSessions] = useState([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);

  // Admin
  const [adminUsers, setAdminUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [adminLoadedAt, setAdminLoadedAt] = useState(0);
  const [newUser, setNewUser] = useState({
    username: "",
    email: "",
    role: "user",
    password: "",
    pin: "",
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  const clearBanners = () => {
    setErrorMessage("");
    setStatusMessage("");
  };

  const loadSessions = useCallback(async () => {
    const res = await listActiveSessions();
    if (res.ok) {
      setSessions(res.data?.sessions || []);
      setSessionsLoaded(true);
    } else if (res.status === 401) {
      onRequireReauth("Your session has expired. Please sign in again.");
    } else {
      setErrorMessage(res.data?.error || "Could not load active sessions.");
    }
  }, [onRequireReauth]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    const [uRes, lRes] = await Promise.all([adminListUsers(), adminFetchAuditLogs(30)]);
    if (uRes.ok) setAdminUsers(uRes.data?.users || []);
    if (lRes.ok) setAuditLogs(lRes.data?.logs || []);
    setAdminLoadedAt(Date.now());
  }, [isAdmin]);

  const handleSelectTab = (nextTab) => {
    clearBanners();
    setTab(nextTab);
    if (nextTab === "sessions") loadSessions();
    if (nextTab === "admin" && isAdmin) loadAdminData();
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await changeAccountPassword({
        currentPassword: pwCurrent,
        newPassword: pwNew,
        confirmPassword: pwConfirm,
      });
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
      if (!res.ok) {
        if (res.status === 401 && /authentication required/i.test(res.data?.error || "")) {
          onRequireReauth("Your session expired. Please sign in again.");
          return;
        }
        setErrorMessage(res.data?.error || "Password could not be updated.");
        return;
      }
      onRequireReauth("Password updated and all sessions invalidated. Please sign in again.");
    } finally {
      setBusy(false);
    }
  };

  const handlePinChange = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await changeAccountPin({
        currentPassword: pinCurrentPw,
        currentPin: pinCurrent,
        newPin: pinNew,
        confirmPin: pinConfirm,
      });
      setPinCurrentPw("");
      setPinCurrent("");
      setPinNew("");
      setPinConfirm("");
      if (!res.ok) {
        if (res.status === 401 && /authentication required/i.test(res.data?.error || "")) {
          onRequireReauth("Your session expired. Please sign in again.");
          return;
        }
        setErrorMessage(res.data?.error || "PIN could not be updated.");
        return;
      }
      onRequireReauth("PIN updated and all sessions invalidated. Please sign in again.");
    } finally {
      setBusy(false);
    }
  };

  const handleStartTotp = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await startTotpSetup(totpPassword);
      setTotpPassword("");
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Unable to start 2FA setup.");
        return;
      }
      setTotpSetupData({ secret: res.data.secret, qrDataUrl: res.data.qrDataUrl });
      setRecoveryCodes([]);
    } finally {
      setBusy(false);
    }
  };

  const handleEnableTotp = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await enableTotp(totpVerifyCode);
      setTotpVerifyCode("");
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Invalid authenticator code.");
        return;
      }
      setTotpSetupData(null);
      setRecoveryCodes(res.data?.recoveryCodes || []);
      setStatusMessage("Two-factor authentication enabled. Save your recovery codes now.");
      onUserUpdated({ ...user, totpEnabled: true });
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTotp = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await disableTotp(disablePw, disableCode);
      setDisablePw("");
      setDisableCode("");
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Unable to disable 2FA.");
        return;
      }
      setRecoveryCodes([]);
      setStatusMessage("Two-factor authentication disabled.");
      onUserUpdated({ ...user, totpEnabled: false });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOne = async (sessionId) => {
    clearBanners();
    setBusy(true);
    try {
      const res = await revokeSessionById(sessionId);
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Unable to revoke session.");
        return;
      }
      if (res.data?.revokedCurrent) {
        onRequireReauth("Current session revoked. Please sign in again.");
        return;
      }
      setStatusMessage("Session revoked.");
      await loadSessions();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAll = async () => {
    clearBanners();
    setBusy(true);
    try {
      const res = await revokeAllSessions();
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Unable to log out all sessions.");
        return;
      }
      onRequireReauth("Logged out from all active sessions.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await adminCreateUser(newUser);
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Could not create account.");
        return;
      }
      setNewUser({ username: "", email: "", role: "user", password: "", pin: "" });
      setStatusMessage(`Account '${res.data.user.username}' created.`);
      await loadAdminData();
    } finally {
      setBusy(false);
    }
  };

  const handleAdminAction = async (targetId, payload, label) => {
    clearBanners();
    setBusy(true);
    try {
      const res = await adminUpdateUser(targetId, payload);
      if (!res.ok) {
        setErrorMessage(res.data?.error || "Action failed.");
        return;
      }
      setStatusMessage(label);
      await loadAdminData();
    } finally {
      setBusy(false);
    }
  };

  const tabs = [
    { id: "credentials", label: "Password & PIN" },
    { id: "totp", label: "Two-Factor (2FA)" },
    { id: "sessions", label: "Sessions" },
    ...(isAdmin ? [{ id: "admin", label: "Accounts" }] : []),
  ];

  return (
    <div
      className="print-hidden fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="security-settings-title"
        className="animate-fade-up w-full max-w-[700px] max-h-[90vh] flex flex-col rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden"
      >
        <div className="h-[3px] w-full bg-gold shrink-0" aria-hidden="true" />

        {/* Header */}
        <div className="px-6 py-4 border-b border-line flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-soft-blue border border-powder-blue flex items-center justify-center text-indigo shrink-0">
              <LockIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="security-settings-title" className="font-heading text-[16px] font-semibold text-indigo leading-tight">
                Security Settings
              </h2>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                Signed in as <span className="font-semibold text-ink">{user?.username}</span> ({user?.role})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close Security Settings"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 border-b border-line bg-surface-subtle flex flex-wrap gap-1.5 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? "bg-royal text-white shadow-sm"
                  : "text-ink-secondary hover:text-indigo hover:bg-soft-blue"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 ledger-scroll">
          {statusMessage && (
            <div role="status" className="rounded-lg bg-paid-soft border border-paid-line px-3.5 py-2.5 text-xs font-medium text-paid">
              {statusMessage}
            </div>
          )}
          {errorMessage && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-crimson-soft border border-crimson-line px-3.5 py-2.5 text-xs font-medium text-crimson">
              <AlertDotIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Tab: Password & PIN */}
          {tab === "credentials" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <form onSubmit={handlePasswordChange} className="rounded-xl border border-line bg-surface-subtle p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo">Change Password</h3>
                <p className="text-[11px] text-ink-muted">Min 12 chars (3 character types) or 16+ char passphrase. Signs out all sessions.</p>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  placeholder="Current password"
                  className="field-control w-full rounded-lg px-3 text-xs"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={pwNew}
                  onChange={(e) => setPwNew(e.target.value)}
                  placeholder="New password"
                  className="field-control w-full rounded-lg px-3 text-xs"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  placeholder="Confirm new password"
                  className="field-control w-full rounded-lg px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 w-full rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold transition-colors disabled:opacity-45"
                >
                  Update Password
                </button>
              </form>

              <form onSubmit={handlePinChange} className="rounded-xl border border-line bg-surface-subtle p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo">Change 4-Digit PIN</h3>
                <p className="text-[11px] text-ink-muted">Requires current password and current PIN. Signs out all sessions.</p>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={pinCurrentPw}
                  onChange={(e) => setPinCurrentPw(e.target.value)}
                  placeholder="Current password"
                  className="field-control w-full rounded-lg px-3 text-xs"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  value={pinCurrent}
                  onChange={(e) => setPinCurrent(sanitizeDigits(e.target.value, 4))}
                  placeholder="Current 4-digit PIN"
                  className="field-control num w-full rounded-lg px-3 text-xs tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  value={pinNew}
                  onChange={(e) => setPinNew(sanitizeDigits(e.target.value, 4))}
                  placeholder="New 4-digit PIN"
                  className="field-control num w-full rounded-lg px-3 text-xs tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(sanitizeDigits(e.target.value, 4))}
                  placeholder="Confirm new 4-digit PIN"
                  className="field-control num w-full rounded-lg px-3 text-xs tracking-widest"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 w-full rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold transition-colors disabled:opacity-45"
                >
                  Update PIN
                </button>
              </form>
            </div>
          )}

          {/* Tab: Two-Factor Authentication */}
          {tab === "totp" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-ink">Authenticator App (TOTP)</div>
                  <div className="text-xs text-ink-muted">Optional 3rd factor using Google Authenticator, Authy, or 1Password.</div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    user?.totpEnabled
                      ? "bg-paid-soft text-paid border-paid-line"
                      : "bg-surface text-ink-muted border-line"
                  }`}
                >
                  {user?.totpEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>

              {recoveryCodes.length > 0 && (
                <div className="rounded-xl border border-amber-line bg-amber-soft p-4 space-y-2">
                  <div className="text-xs font-bold text-amber uppercase tracking-wider">
                    Save Single-Use Recovery Codes Now
                  </div>
                  <p className="text-[11px] text-ink-secondary">
                    These codes are shown only once and can be used if you lose access to your authenticator app.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {recoveryCodes.map((c) => (
                      <code key={c} className="num text-xs font-semibold bg-surface border border-amber-line rounded px-2 py-1 text-center text-ink">
                        {c}
                      </code>
                    ))}
                  </div>
                </div>
              )}

              {!user?.totpEnabled ? (
                totpSetupData ? (
                  <form onSubmit={handleEnableTotp} className="rounded-xl border border-line p-4 space-y-4">
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <img
                        src={totpSetupData.qrDataUrl}
                        alt="Authenticator QR code"
                        className="w-40 h-40 rounded-lg border border-line bg-white p-1 shrink-0"
                      />
                      <div className="space-y-2 text-xs text-ink-secondary min-w-0">
                        <p className="font-medium text-ink">1. Scan this QR code in your authenticator app.</p>
                        <p>Or enter this setup key manually:</p>
                        <code className="block break-all rounded-lg bg-surface-subtle border border-line px-3 py-2 text-[11px] font-semibold text-indigo">
                          {totpSetupData.secret}
                        </code>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={totpVerifyCode}
                        onChange={(e) => setTotpVerifyCode(sanitizeDigits(e.target.value, 6))}
                        placeholder="Enter 6-digit code to confirm"
                        className="field-control num flex-1 rounded-lg px-3 text-sm tracking-widest"
                      />
                      <button
                        type="submit"
                        disabled={busy || totpVerifyCode.length !== 6}
                        className="h-10 px-4 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold disabled:opacity-45"
                      >
                        Enable 2FA
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleStartTotp} className="rounded-xl border border-line p-4 space-y-3">
                    <label htmlFor="totp-setup-pw" className="block text-xs font-medium text-ink-secondary">
                      Confirm current password to begin setup
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="totp-setup-pw"
                        type="password"
                        autoComplete="current-password"
                        value={totpPassword}
                        onChange={(e) => setTotpPassword(e.target.value)}
                        placeholder="Current password"
                        className="field-control flex-1 rounded-lg px-3 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy || !totpPassword}
                        className="h-10 px-4 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold disabled:opacity-45"
                      >
                        Set Up 2FA
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <form onSubmit={handleDisableTotp} className="rounded-xl border border-line p-4 space-y-3">
                  <div className="text-xs font-semibold text-ink">Disable Two-Factor Authentication</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      placeholder="Current password"
                      className="field-control rounded-lg px-3 text-xs"
                    />
                    <input
                      type="text"
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      placeholder="6-digit code or recovery code"
                      className="field-control num rounded-lg px-3 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !disablePw || !disableCode.trim()}
                    className="h-9 px-4 rounded-lg border border-crimson-line bg-crimson-soft text-crimson text-xs font-semibold hover:opacity-90 disabled:opacity-45"
                  >
                    Disable 2FA
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Tab: Active Sessions */}
          {tab === "sessions" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-muted">
                  Idle timeout: 15 minutes · Absolute session lifetime: 12 hours.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onLogout}
                    className="h-8 px-3 rounded-lg border border-line bg-surface hover:bg-surface-alt text-xs font-semibold text-ink"
                  >
                    Log out
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRevokeAll}
                    className="h-8 px-3 rounded-lg border border-crimson-line bg-crimson-soft text-crimson text-xs font-semibold hover:opacity-90"
                  >
                    Log out all sessions
                  </button>
                </div>
              </div>

              {!sessionsLoaded ? (
                <p className="text-xs text-ink-muted">Loading active sessions…</p>
              ) : sessions.length === 0 ? (
                <p className="text-xs text-ink-muted">No active sessions found.</p>
              ) : (
                <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {sessions.map((s) => (
                    <div key={s.id} className="px-4 py-3 bg-surface flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink">{s.ipAddress || "Unknown IP"}</span>
                          {s.isCurrent && (
                            <span className="px-2 py-0.5 rounded-full bg-soft-blue border border-powder-blue text-[10px] font-semibold text-indigo">
                              Current session
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate max-w-[420px]">
                          {s.userAgent || "Unknown device"}
                        </div>
                        <div className="num text-[11px] text-ink-muted">
                          Active: {formatTimestamp(s.lastActivityAt)} · Expires: {formatTimestamp(s.expiresAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeOne(s.id)}
                        className="h-7 px-2.5 rounded-md border border-line hover:border-crimson-line hover:bg-crimson-soft hover:text-crimson text-[11px] font-semibold text-ink-secondary transition-colors"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab: Admin Accounts & Security Audit Log */}
          {tab === "admin" && isAdmin && (
            <div className="space-y-5">
              <form onSubmit={handleCreateUser} className="rounded-xl border border-line bg-surface-subtle p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo">
                  Create Authorized Account
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={newUser.username}
                    onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
                    placeholder="Username (lowercase)"
                    className="field-control rounded-lg px-3 text-xs"
                  />
                  <input
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                    placeholder="Email address"
                    className="field-control rounded-lg px-3 text-xs"
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newUser.password}
                    onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                    placeholder="Initial password (min 12 chars)"
                    className="field-control rounded-lg px-3 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="off"
                      value={newUser.pin}
                      onChange={(e) => setNewUser((p) => ({ ...p, pin: sanitizeDigits(e.target.value, 4) }))}
                      placeholder="4-digit PIN"
                      className="field-control num rounded-lg px-3 text-xs tracking-widest"
                    />
                    <select
                      value={newUser.role}
                      onChange={(e) => setNewUser((p) => ({ ...p, role: e.target.value }))}
                      className="field-control rounded-lg px-2 text-xs font-medium"
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 px-4 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold disabled:opacity-45"
                >
                  Create Account
                </button>
              </form>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo">Authorized Accounts</h3>
                <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {adminUsers.map((u) => (
                    <div key={u.id} className="px-4 py-3 bg-surface flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink">
                          {u.username}{" "}
                          <span className="font-normal text-ink-muted">({u.email})</span>
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Role: {u.role} · {u.is_active ? "Active" : "Disabled"} · 2FA: {u.totp_enabled ? "On" : "Off"}
                          {u.locked_until && new Date(u.locked_until).getTime() > adminLoadedAt
                            ? " · Temporarily locked"
                            : ""}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdminAction(u.id, { unlock: true }, `Unlocked '${u.username}'.`)}
                          className="h-7 px-2 rounded border border-line hover:bg-soft-blue text-[11px] font-medium text-ink-secondary"
                        >
                          Unlock
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleAdminAction(u.id, { revokeSessions: true }, `Revoked sessions for '${u.username}'.`)
                          }
                          className="h-7 px-2 rounded border border-line hover:bg-soft-blue text-[11px] font-medium text-ink-secondary"
                        >
                          Revoke Sessions
                        </button>
                        {u.id !== user?.id && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAdminAction(
                                u.id,
                                { isActive: !u.is_active },
                                `${u.is_active ? "Disabled" : "Enabled"} '${u.username}'.`
                              )
                            }
                            className="h-7 px-2 rounded border border-line hover:bg-crimson-soft hover:text-crimson text-[11px] font-medium text-ink-secondary"
                          >
                            {u.is_active ? "Disable" : "Enable"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo">Recent Security Events</h3>
                <div className="max-h-48 overflow-y-auto divide-y divide-line rounded-xl border border-line ledger-scroll">
                  {auditLogs.map((l) => (
                    <div key={l.id} className="px-3.5 py-2 bg-surface flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">{l.event_type}</span>{" "}
                        <span className="text-ink-muted">
                          ({l.outcome}){l.target_username ? ` · ${l.target_username}` : ""} · {l.ip_address || "—"}
                        </span>
                      </div>
                      <span className="num text-ink-muted shrink-0">{formatTimestamp(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
