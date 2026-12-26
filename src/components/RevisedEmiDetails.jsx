import { useMemo } from "react";
import { calculateEMI, formatINR } from "../utils/loanMath";

function formatMonthYear(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "—";
  const [y, m] = ym.split("-").map(Number);
  const date = new Date(y, m - 1, 1);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", { month: "long", year: "numeric" });
}

function formatDDMMYYYY(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "—";
  const [y, m, d] = dateStr.split("-");
  return `${d}-${m}-${y}`;
}

export default function RevisedEmiDetails({
  enabled,
  onToggle,
  totalOutstandingBalance,
  roiRate,
  roiLabel,
  loanDetailsRoiLabel,
  instalments,
  setInstalments,
  effectiveMonth,
  setEffectiveMonth,
  paidOn,
  setPaidOn,
}) {
  const {
    balanceNum,
    balanceError,
    roiError,
    instalmentsTrimmed,
    instalmentsError,
    calculatedEMI,
    calcError,
  } = useMemo(() => {
    const bal = Number(totalOutstandingBalance);
    const roi = Number(roiRate);
    const trimmed = String(instalments ?? "").trim();
    const n = Number(trimmed);

    const instErr =
      trimmed !== "" &&
      (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(n) || n < 1)
        ? "Enter a positive whole number of instalments (1 or more)."
        : "";

    const balErr =
      !Number.isFinite(bal) || bal < 0
        ? "Outstanding balance cannot be negative."
        : "";

    const rateErr =
      !Number.isFinite(roi) || roi < 0
        ? "Applicable interest rate is invalid."
        : roi === 0
        ? "0.00% ROI is not supported by the existing EMI formula (requires ROI > 0%)."
        : "";

    let emi = null;
    let err = "";

    if (!balErr && !rateErr && trimmed !== "" && !instErr) {
      if (bal === 0) {
        emi = 0;
      } else {
        const rawEMI = calculateEMI(bal, roi, n);
        if (Number.isFinite(rawEMI) && rawEMI >= 0) {
          emi = rawEMI;
        } else {
          err = "Unable to calculate a valid EMI for these inputs.";
        }
      }
    }

    return {
      balanceNum: bal,
      balanceError: balErr,
      roiError: rateErr,
      instalmentsTrimmed: trimmed,
      instalmentsError: instErr,
      calculatedEMI: emi,
      calcError: err,
    };
  }, [totalOutstandingBalance, roiRate, instalments]);

  const emiStatusMessage = balanceError || roiError || calcError;

  return (
    <section
      aria-label="Revised EMI Details"
      className={
        enabled
          ? "mt-8 pt-6 border-t border-line print:mt-2 print:pt-0 print:border-t-0"
          : "print-hidden mt-8 pt-6 border-t border-line"
      }
    >
      {/* Enable / Disable Toggle Bar (never printed) */}
      <div className="print-hidden rounded-xl bg-surface border border-line px-5 py-3.5 shadow-ledger flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-indigo leading-tight">
            Revised EMI
          </div>
          <p className="text-xs text-ink-muted mt-0.5 leading-snug">
            {enabled
              ? "Enabled — included in printed statements without modifying the existing EMI schedule."
              : "Disabled — Revised EMI Details are hidden from view and excluded from printed statements."}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? "Disable Revised EMI" : "Enable Revised EMI"}
          onClick={onToggle}
          className="inline-flex items-center gap-2 focus:outline-none group shrink-0"
        >
          <span
            className={`text-xs font-semibold transition-colors ${
              enabled ? "text-indigo" : "text-ink-muted"
            }`}
          >
            {enabled ? "Enabled" : "Disabled"}
          </span>
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors ${
              enabled
                ? "bg-royal border-royal"
                : "bg-surface-alt border-line-strong"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                enabled ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
      </div>

      {/* Screen-Only REVISED EMI DETAILS Card (rendered only when enabled) */}
      {enabled && (
        <div className="print-hidden animate-fade-up mt-3 rounded-xl bg-surface border border-line border-t-[3px] border-t-royal shadow-ledger p-6">
          <h2 className="font-heading text-xs font-bold tracking-wider uppercase text-indigo pb-3 mb-4 border-b border-line">
            REVISED EMI DETAILS
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* 1. Total Outstanding Balance (auto from EMI engine; read-only & highlighted) */}
            <div className="rounded-lg border border-powder-blue bg-soft-blue/70 px-4 py-3 flex flex-col justify-between gap-1">
              <span className="text-xs font-semibold text-indigo">
                Total Outstanding Balance
              </span>
              <div
                className={`num text-xl font-bold leading-tight ${
                  balanceError ? "text-crimson" : "text-indigo"
                }`}
              >
                {balanceError ? "—" : formatINR(balanceNum)}
              </div>
              {balanceError && (
                <span role="alert" className="text-[11px] font-medium text-crimson">
                  {balanceError}
                </span>
              )}
            </div>

            {/* 2. No. of Instalments (user-editable positive integer) */}
            <div className="rounded-lg border border-line bg-surface px-4 py-3 flex flex-col justify-between gap-1.5">
              <label
                htmlFor="revised-emi-instalments"
                className="text-xs font-medium text-ink-secondary"
              >
                No. of Instalments
              </label>
              <input
                id="revised-emi-instalments"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                aria-invalid={Boolean(instalmentsError)}
                value={instalments}
                onChange={(e) => setInstalments(e.target.value)}
                placeholder="Enter instalments"
                className={`field-control num no-spinner w-full px-3 rounded-lg text-sm font-medium ${
                  instalmentsError ? "border-crimson focus:border-crimson" : ""
                }`}
              />
              {instalmentsError && (
                <span role="alert" className="text-[11px] font-medium text-crimson">
                  {instalmentsError}
                </span>
              )}
            </div>

            {/* 3. Rate of Interest (ROI) (auto from active loan policy/engine; read-only) */}
            <div className="rounded-lg border border-line bg-surface-subtle px-4 py-3 flex flex-col justify-between gap-1">
              <span className="text-xs font-medium text-ink-secondary">
                Rate of Interest (ROI)
              </span>
              <div
                className={`num text-lg font-semibold leading-tight ${
                  roiError ? "text-crimson" : "text-indigo"
                }`}
              >
                {roiLabel}
              </div>
              {roiError && (
                <span role="alert" className="text-[11px] font-medium text-crimson">
                  {roiError}
                </span>
              )}
            </div>

            {/* 4. Revised EMI Amount (auto-calculated via calculateEMI; read-only & highlighted) */}
            <div
              className={`rounded-lg border px-4 py-3 flex flex-col justify-between gap-1 ${
                emiStatusMessage
                  ? "border-crimson-line bg-crimson-soft/40"
                  : "border-royal/35 bg-soft-blue/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo">
                  Revised EMI Amount
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface border border-powder-blue text-[10px] font-semibold text-royal whitespace-nowrap">
                  Auto-calculated
                </span>
              </div>
              <div
                aria-live="polite"
                className={`num text-xl font-bold leading-tight ${
                  calculatedEMI !== null
                    ? "text-indigo"
                    : emiStatusMessage
                    ? "text-crimson"
                    : "text-ink-muted"
                }`}
              >
                {calculatedEMI !== null ? formatINR(calculatedEMI) : "—"}
              </div>
              {emiStatusMessage ? (
                <span role="alert" className="text-[11px] font-medium text-crimson">
                  {emiStatusMessage}
                </span>
              ) : instalmentsTrimmed === "" ? (
                <span className="text-[11px] text-ink-muted">
                  Enter No. of Instalments to calculate.
                </span>
              ) : null}
            </div>

            {/* 5. Effected from Salary of (month/year selector) */}
            <div className="rounded-lg border border-line bg-surface px-4 py-3 flex flex-col justify-between gap-1.5">
              <label
                htmlFor="revised-emi-salary-month"
                className="text-xs font-medium text-ink-secondary"
              >
                Effected from Salary of
              </label>
              <input
                id="revised-emi-salary-month"
                type="month"
                value={effectiveMonth}
                onChange={(e) => setEffectiveMonth(e.target.value)}
                className="field-control num w-full px-3 rounded-lg text-sm font-medium"
              />
            </div>

            {/* 6. Paid On (date picker) */}
            <div className="rounded-lg border border-line bg-surface px-4 py-3 flex flex-col justify-between gap-1.5">
              <label
                htmlFor="revised-emi-paid-on"
                className="text-xs font-medium text-ink-secondary"
              >
                Paid On
              </label>
              <input
                id="revised-emi-paid-on"
                type="date"
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
                className="field-control num w-full px-3 rounded-lg text-sm font-medium"
              />
            </div>
          </div>
        </div>
      )}

      {/* Print-Only REVISED EMI DETAILS Block (avoids duplicating Balance & ROI already shown above) */}
      {enabled && (
        <div className="print-only print-summary-block rounded border border-powder-blue bg-surface-subtle px-3 py-2 border-l-[3px] border-l-royal">
          <div className="text-[6.6pt] font-bold tracking-wider text-indigo uppercase mb-1.5">
            REVISED EMI DETAILS
          </div>
          <div className="grid grid-cols-4 gap-x-4 gap-y-1.5">
            <div className="min-w-0">
              <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                No. of Instalments
              </div>
              <div className="num text-[8pt] font-semibold text-ink leading-tight mt-0.5">
                {instalmentsTrimmed && !instalmentsError ? instalmentsTrimmed : "—"}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                Revised EMI Amount
              </div>
              <div className="num text-[8.6pt] font-bold text-indigo leading-tight mt-0.5">
                {calculatedEMI !== null ? formatINR(calculatedEMI) : "—"}
                {calculatedEMI !== null &&
                  loanDetailsRoiLabel &&
                  loanDetailsRoiLabel.includes("–") && (
                    <span className="ml-1 text-[6.2pt] font-medium text-ink-muted">
                      @ {roiLabel}
                    </span>
                  )}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                Effected from Salary of
              </div>
              <div className="num text-[8pt] font-semibold text-ink leading-tight mt-0.5">
                {formatMonthYear(effectiveMonth)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                Paid On
              </div>
              <div className="num text-[8pt] font-semibold text-ink leading-tight mt-0.5">
                {formatDDMMYYYY(paidOn)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
