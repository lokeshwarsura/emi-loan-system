import { useEffect, useRef, useState } from "react";
import { PIN_LENGTH, changePin } from "../utils/pinAccess";
import { AlertDotIcon, LockIcon, XIcon } from "./Icons";

const sanitizeDigits = (raw) => String(raw ?? "").replace(/\D/g, "").slice(0, PIN_LENGTH);

export default function ChangePinModal({ onCancel, onSuccess }) {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState("");
  const [saving, setSaving] = useState(false);

  const currentInputRef = useRef(null);

  useEffect(() => {
    if (currentInputRef.current) {
      currentInputRef.current.focus();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !saving) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, saving]);

  const clearError = (field) => {
    if (error && (!field || errorField === field || errorField === "form")) {
      setError("");
      setErrorField("");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setError("");
    setErrorField("");

    try {
      const result = await changePin(currentPin, newPin, confirmPin);
      if (!result.ok) {
        setError(result.error);
        setErrorField(result.field || "form");
        if (result.field === "current") {
          setCurrentPin("");
        }
        return;
      }

      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      onSuccess("PIN changed successfully.");
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (field) =>
    `field-control num w-full rounded-lg px-3.5 text-sm font-medium tracking-[0.25em] placeholder:tracking-normal ${
      errorField === field
        ? "border-crimson bg-crimson-soft/30 focus:border-crimson focus:ring-crimson/20"
        : ""
    }`;

  return (
    <div
      className="print-hidden fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-pin-title"
        className="animate-fade-up w-full max-w-[400px] rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden"
      >
        <div className="h-[3px] w-full bg-gold" aria-hidden="true" />

        {/* Header */}
        <div className="px-6 py-4 border-b border-line flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-soft-blue border border-powder-blue flex items-center justify-center text-indigo shrink-0">
              <LockIcon className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="change-pin-title"
                className="font-heading text-[16px] font-semibold text-ink leading-tight"
              >
                Change PIN
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Update your 4-digit access PIN
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors disabled:opacity-40"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4" noValidate>
          <div>
            <label
              htmlFor="current-pin-input"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Current PIN
            </label>
            <input
              ref={currentInputRef}
              id="current-pin-input"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={PIN_LENGTH}
              autoComplete="off"
              value={currentPin}
              disabled={saving}
              onChange={(e) => {
                setCurrentPin(sanitizeDigits(e.target.value));
                clearError("current");
              }}
              placeholder="Enter 4-digit current PIN"
              aria-invalid={errorField === "current"}
              className={inputClass("current")}
            />
          </div>

          <div>
            <label
              htmlFor="new-pin-input"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              New PIN
            </label>
            <input
              id="new-pin-input"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={PIN_LENGTH}
              autoComplete="off"
              value={newPin}
              disabled={saving}
              onChange={(e) => {
                setNewPin(sanitizeDigits(e.target.value));
                clearError("new");
              }}
              placeholder="Enter 4-digit new PIN"
              aria-invalid={errorField === "new"}
              className={inputClass("new")}
            />
          </div>

          <div>
            <label
              htmlFor="confirm-pin-input"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Confirm New PIN
            </label>
            <input
              id="confirm-pin-input"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={PIN_LENGTH}
              autoComplete="off"
              value={confirmPin}
              disabled={saving}
              onChange={(e) => {
                setConfirmPin(sanitizeDigits(e.target.value));
                clearError("confirm");
              }}
              placeholder="Re-enter 4-digit new PIN"
              aria-invalid={errorField === "confirm"}
              className={inputClass("confirm")}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg bg-crimson-soft border border-crimson-line px-3 py-2 text-xs font-medium text-crimson"
            >
              <AlertDotIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-[11px] text-ink-muted leading-relaxed">
            Stored as a salted SHA-256 hash in this browser. Your current session stays unlocked after saving.
          </p>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="h-9 px-3.5 rounded-lg border border-line bg-surface hover:bg-surface-alt text-xs font-medium text-ink-secondary hover:text-ink transition-colors disabled:opacity-45"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold transition-colors shadow-sm disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save New PIN"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
