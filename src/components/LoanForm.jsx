import { formatINR, formatRate } from "../utils/loanMath";
import { LOAN_CATEGORIES, getCategoryConfig } from "../utils/loanPolicy";
import { CalendarIcon, RefreshIcon, SlidersIcon } from "./Icons";

const AMOUNT_PRESETS = [
  { label: "₹1L", value: 100000 },
  { label: "₹5L", value: 500000 },
  { label: "₹10L", value: 1000000 },
  { label: "₹25L", value: 2500000 },
];

const TENURE_PRESETS = [12, 24, 36, 60];

export default function LoanForm({
  loanAmount,
  setLoanAmount,
  interestRate,
  setInterestRate,
  autoPeriodicRate,
  setAutoPeriodicRate,
  loanCategory,
  onCategoryChange,
  loanSubcategory,
  setLoanSubcategory,
  applicationDate,
  setApplicationDate,
  loanStartDate,
  setLoanStartDate,
  setCaseType,
  tenure,
  setTenure,
  startMonth,
  setStartMonth,
  policy,
  onGenerate,
  isDirty,
  previewEMI,
}) {
  const categoryConfig = getCategoryConfig(loanCategory);
  const hasSubcategories = categoryConfig.subcategories.length > 0;
  const resolvedStartRate = policy.resolveRate(startMonth, interestRate);
  const startPeriod =
    policy.mode === "periodic" ? policy.resolvePeriod(startMonth) : null;
  const needsFallbackRate = policy.mode === "periodic" && !startPeriod;
  const isPenal = policy.isPenal;

  const handleSubmit = (e) => {
    e.preventDefault();
    onGenerate();
  };

  return (
    <section className="print-hidden animate-fade-up stagger-1 rounded-xl border border-line bg-surface shadow-ledger flex flex-col h-full">
      {/* Panel Header */}
      <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border ${
              isPenal
                ? "bg-crimson-soft text-crimson border-crimson/25"
                : "bg-accent-soft text-accent border-accent/15"
            }`}
          >
            <SlidersIcon className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink tracking-tight leading-tight">
              Loan Parameters
            </h2>
            <p className="text-[11px] text-ink-muted">
              Classification, policy dates &amp; terms
            </p>
          </div>
        </div>

        {isDirty && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brass-soft text-brass border border-brass/25 text-[10px] font-semibold uppercase tracking-[0.08em]">
            <span className="w-1.5 h-1.5 rounded-full bg-brass" />
            Modified
          </span>
        )}
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-3.5">
          {/* Loan Category & Subcategory */}
          <div className={`grid gap-3 ${hasSubcategories ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
            <div>
              <label
                htmlFor="loan-category-select"
                className="block text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary mb-1.5"
              >
                Loan Category
              </label>
              <select
                id="loan-category-select"
                value={loanCategory}
                onChange={(e) => onCategoryChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs sm:text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
              >
                {LOAN_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {hasSubcategories && (
              <div>
                <label
                  htmlFor="loan-subcategory-select"
                  className="block text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary mb-1.5"
                >
                  Subcategory
                </label>
                <select
                  id="loan-subcategory-select"
                  value={loanSubcategory}
                  onChange={(e) => setLoanSubcategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs sm:text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
                >
                  {categoryConfig.subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Normal / Penal Classification */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary">
                Case Classification
              </span>
              {isPenal && (
                <span className="num text-[10px] font-semibold uppercase tracking-[0.08em] text-crimson">
                  Flat 11.00% Override
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 rounded-lg border border-line bg-surface-alt/70 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setCaseType("normal")}
                className={`py-1.5 px-3 rounded-md text-xs font-semibold transition-colors ${
                  !isPenal
                    ? "bg-surface text-accent shadow-sm border border-line/70"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Normal Case
              </button>
              <button
                type="button"
                onClick={() => setCaseType("penal")}
                className={`py-1.5 px-3 rounded-md text-xs font-semibold transition-colors ${
                  isPenal
                    ? "bg-crimson text-[#FFFEFB] shadow-sm"
                    : "text-ink-muted hover:text-crimson"
                }`}
              >
                Penal Case (11%)
              </button>
            </div>
          </div>

          {/* Loan Amount */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="loan-amount-input"
                className="text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary"
              >
                Sanctioned Loan Amount
              </label>
              <span className="num text-[11px] text-ink-muted">
                {formatINR(loanAmount)}
              </span>
            </div>
            <div className="relative">
              <span className="num pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-sm font-medium text-ink-muted">
                ₹
              </span>
              <input
                id="loan-amount-input"
                type="number"
                value={loanAmount}
                onChange={(e) => setLoanAmount(e.target.value)}
                className="num no-spinner w-full pl-8 pr-3.5 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {AMOUNT_PRESETS.map((preset) => {
                const active = Number(loanAmount) === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setLoanAmount(preset.value)}
                    className={`num px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-surface-alt/50 text-ink-secondary hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rate Mode Switch + Detected ROI & Tenure */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor={policy.mode === "manual" ? "interest-rate-input" : undefined}
                className="text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary"
              >
                Interest Rate (ROI)
              </label>
              <div className="inline-flex rounded-md border border-line bg-surface-alt/70 p-0.5">
                <button
                  type="button"
                  disabled={isPenal}
                  onClick={() => setAutoPeriodicRate(true)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    autoPeriodicRate && !isPenal
                      ? "bg-accent text-[#FFFEFB]"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Auto Policy
                </button>
                <button
                  type="button"
                  disabled={isPenal}
                  onClick={() => setAutoPeriodicRate(false)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    !autoPeriodicRate && !isPenal
                      ? "bg-surface text-ink shadow-sm border border-line/70"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Fixed
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                {policy.mode === "manual" ? (
                  <div className="relative">
                    <input
                      id="interest-rate-input"
                      type="number"
                      step="any"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      className="num no-spinner w-full pl-3.5 pr-12 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
                    />
                    <span className="num pointer-events-none absolute inset-y-0 right-0 pr-3 flex items-center text-[11px] font-medium text-ink-muted">
                      % p.a.
                    </span>
                  </div>
                ) : (
                  <div
                    className={`w-full px-3 py-2 rounded-lg border flex items-center justify-between gap-1.5 ${
                      isPenal
                        ? "border-crimson/35 bg-crimson-soft/50"
                        : policy.isFixedByPolicy
                        ? "border-brass/35 bg-brass-soft/50"
                        : "border-accent/30 bg-accent-soft/45"
                    }`}
                  >
                    <span
                      className={`num text-sm font-semibold ${
                        isPenal
                          ? "text-crimson"
                          : policy.isFixedByPolicy
                          ? "text-brass"
                          : "text-accent"
                      }`}
                    >
                      {formatRate(resolvedStartRate)}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.08em] font-semibold text-ink-muted truncate">
                      {isPenal
                        ? "Penal"
                        : policy.isFixedByPolicy
                        ? "Policy"
                        : startPeriod
                        ? "By Date"
                        : "Fallback"}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="relative">
                  <input
                    id="tenure-input"
                    aria-label="Repayment Tenure in months"
                    type="number"
                    value={tenure}
                    onChange={(e) => setTenure(e.target.value)}
                    className="num no-spinner w-full pl-3.5 pr-10 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
                  />
                  <span className="num pointer-events-none absolute inset-y-0 right-0 pr-3 flex items-center text-[11px] font-medium text-ink-muted">
                    mo
                  </span>
                </div>
              </div>
            </div>

            {needsFallbackRate && (
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-brass">
                <span>Date precedes {policy.earliestDateLabel}; fallback ROI:</span>
                <input
                  id="interest-rate-input"
                  type="number"
                  step="any"
                  aria-label="Fallback interest rate prior to schedule start"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="num no-spinner w-20 px-2 py-0.5 text-right rounded border border-brass/35 bg-surface text-ink text-[11px] font-medium focus:outline-none focus:border-accent"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[10px] uppercase tracking-[0.1em] text-ink-muted mr-1">
                Tenure:
              </span>
              {TENURE_PRESETS.map((m) => {
                const active = Number(tenure) === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTenure(m)}
                    className={`num px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-surface-alt/50 text-ink-secondary hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>
          </div>

          {/* Three Independent Policy & Schedule Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="application-date-input"
                className="flex items-center justify-between text-[10px] uppercase tracking-[0.11em] font-semibold text-ink-secondary mb-1"
              >
                <span>Application Date</span>
                <span className="font-normal normal-case tracking-normal text-ink-muted">
                  Eligibility
                </span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 pl-2.5 flex items-center text-ink-muted">
                  <CalendarIcon className="w-3.5 h-3.5" />
                </span>
                <input
                  id="application-date-input"
                  type="date"
                  value={applicationDate}
                  onChange={(e) => setApplicationDate(e.target.value)}
                  className="num w-full pl-8 pr-2.5 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="loan-start-date-input"
                className="flex items-center justify-between text-[10px] uppercase tracking-[0.11em] font-semibold text-ink-secondary mb-1"
              >
                <span>Loan Start Date</span>
                <span className="font-normal normal-case tracking-normal text-ink-muted">
                  Penal Ref.
                </span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 pl-2.5 flex items-center text-ink-muted">
                  <CalendarIcon className="w-3.5 h-3.5" />
                </span>
                <input
                  id="loan-start-date-input"
                  type="date"
                  value={loanStartDate}
                  onChange={(e) => setLoanStartDate(e.target.value)}
                  className="num w-full pl-8 pr-2.5 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="start-month-input"
              className="flex items-center justify-between text-[10px] uppercase tracking-[0.11em] font-semibold text-ink-secondary mb-1"
            >
              <span>EMI Start Date</span>
              <span className="font-normal normal-case tracking-normal text-ink-muted">
                Repayment Schedule
              </span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 pl-2.5 flex items-center text-ink-muted">
                <CalendarIcon className="w-3.5 h-3.5" />
              </span>
              <input
                id="start-month-input"
                type="date"
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
                className="num w-full pl-8 pr-3 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
              />
            </div>
          </div>

          {/* Concise Policy Selection Explanation */}
          <div
            className={`rounded-lg border px-3 py-2.5 text-[11px] leading-relaxed ${
              isPenal
                ? "border-crimson/25 bg-crimson-soft/40 text-ink"
                : policy.isFixedByPolicy
                ? "border-brass/30 bg-brass-soft/40 text-ink"
                : "border-line bg-surface-alt/40 text-ink-secondary"
            }`}
          >
            <div
              className={`font-semibold text-[10px] uppercase tracking-[0.09em] mb-0.5 ${
                isPenal
                  ? "text-crimson"
                  : policy.isFixedByPolicy
                  ? "text-brass"
                  : "text-accent"
              }`}
            >
              {policy.shortRuleLabel}
            </div>
            <p>{policy.reason}</p>
            {isPenal && startMonth && loanStartDate && startMonth < loanStartDate && (
              <p className="mt-1 text-crimson font-medium">
                Note: EMI Start Date is earlier than Loan Start Date; flat 11.00% penal rate still applies across all rows.
              </p>
            )}
          </div>
        </div>

        {/* Live Formula Preview & Action Button */}
        <div className="space-y-3 pt-3 border-t border-line">
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-muted">Estimated Base EMI</span>
            <span className="num font-semibold text-ink">
              {Number.isFinite(previewEMI) && previewEMI > 0
                ? formatINR(previewEMI)
                : "—"}
              <span className="text-ink-muted font-normal"> / mo</span>
            </span>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-[#FFFEFB] text-sm font-semibold tracking-tight shadow-sm transition-all active:scale-[0.99]"
          >
            <RefreshIcon className="w-4 h-4" />
            Generate EMI Schedule
          </button>

          {isDirty && (
            <p className="text-[11px] text-brass text-center leading-snug">
              Regenerate to rebuild the schedule using updated loan parameters.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
