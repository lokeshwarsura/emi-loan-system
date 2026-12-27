import { formatINR, formatRate } from "../utils/loanMath";
import { LOAN_CATEGORIES, getCategoryConfig } from "../utils/loanPolicy";
import { RefreshIcon } from "./Icons";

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
  applicationDateEnabled,
  setApplicationDateEnabled,
  applicationDate,
  setApplicationDate,
  setCaseType,
  tenure,
  setTenure,
  startMonth,
  setStartMonth,
  policy,
  onGenerate,
  isDirty,
  previewEMI,
  error,
  extendTenure,
  onToggleExtension,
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
    <section className="print-hidden bg-surface flex flex-col h-full">
      {/* Prominent Primary Section Header */}
      <div className="px-6 py-5 border-b border-line bg-surface-subtle flex items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[18px] font-semibold text-indigo leading-tight">
            Loan Parameters
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Configure loan category, classification, dates, and repayment terms
          </p>
        </div>

        {isDirty ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-soft border border-amber-line text-[11px] font-semibold text-amber whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber" />
            Modified
          </span>
        ) : (
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-soft-blue border border-powder-blue text-[11px] font-semibold text-royal whitespace-nowrap">
            Primary setup
          </span>
        )}
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} noValidate className="p-6 flex-1 flex flex-col justify-between gap-6">
        <div className="space-y-5">
          {/* Loan Category & Subcategory */}
          <div className={`grid gap-3 ${hasSubcategories ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
            <div>
              <label
                htmlFor="loan-category-select"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Loan category
              </label>
              <select
                id="loan-category-select"
                value={loanCategory}
                onChange={(e) => onCategoryChange(e.target.value)}
                className="field-control w-full px-3 rounded-lg text-[13px] font-medium"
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
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Subcategory
                </label>
                <select
                  id="loan-subcategory-select"
                  value={loanSubcategory}
                  onChange={(e) => setLoanSubcategory(e.target.value)}
                  className="field-control w-full px-3 rounded-lg text-[13px] font-medium"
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
              <span className="text-xs font-medium text-ink-secondary">
                Case classification
              </span>
              {isPenal && (
                <span className="num text-[11px] font-medium text-crimson">
                  Flat 11.00% override
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 h-10 rounded-lg border border-powder-blue bg-soft-blue/60 p-1 gap-1">
              <button
                type="button"
                onClick={() => setCaseType("normal")}
                className={`rounded-md text-xs font-semibold transition-colors ${
                  !isPenal
                    ? "bg-royal text-white shadow-sm"
                    : "text-ink-secondary hover:text-indigo"
                }`}
              >
                Normal case
              </button>
              <button
                type="button"
                onClick={() => setCaseType("penal")}
                className={`rounded-md text-xs font-semibold transition-colors ${
                  isPenal
                    ? "bg-crimson-soft text-crimson border border-crimson-line shadow-sm"
                    : "text-ink-secondary hover:text-crimson"
                }`}
              >
                Penal case (11%)
              </button>
            </div>
          </div>

          {/* Sanctioned Amount */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="loan-amount-input"
                className="text-xs font-medium text-ink-secondary"
              >
                Sanctioned amount
              </label>
              <span className="num text-xs text-ink-muted">
                {formatINR(loanAmount)}
              </span>
            </div>
            <div className="relative">
              <span className="num pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-sm text-ink-muted">
                ₹
              </span>
              <input
                id="loan-amount-input"
                type="number"
                value={loanAmount}
                onChange={(e) => setLoanAmount(e.target.value)}
                className="field-control num no-spinner w-full pl-8 pr-3.5 rounded-lg text-sm font-medium"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {AMOUNT_PRESETS.map((preset) => {
                const active = Number(loanAmount) === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setLoanAmount(preset.value)}
                    className={`num h-7 px-2.5 rounded-md text-xs font-medium border transition-colors ${
                      active
                        ? "border-royal bg-soft-blue text-indigo font-semibold"
                        : "border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interest Rate & Tenure */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor={policy.mode === "manual" ? "interest-rate-input" : undefined}
                className="text-xs font-medium text-ink-secondary"
              >
                Interest rate &amp; tenure
              </label>
              <div className="inline-flex items-center rounded-lg border border-powder-blue bg-soft-blue/60 p-0.5 gap-0.5 text-[11px]">
                <button
                  type="button"
                  disabled={isPenal}
                  onClick={() => setAutoPeriodicRate(true)}
                  className={`px-2.5 py-1 rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    autoPeriodicRate && !isPenal
                      ? "bg-royal text-white font-semibold shadow-sm"
                      : "text-ink-secondary font-medium hover:text-indigo"
                  }`}
                >
                  Auto policy
                </button>
                <button
                  type="button"
                  disabled={isPenal}
                  onClick={() => setAutoPeriodicRate(false)}
                  className={`px-2.5 py-1 rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    !autoPeriodicRate && !isPenal
                      ? "bg-royal text-white font-semibold shadow-sm"
                      : "text-ink-secondary font-medium hover:text-indigo"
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
                      className="field-control num no-spinner w-full pl-3.5 pr-12 rounded-lg text-sm font-medium"
                    />
                    <span className="num pointer-events-none absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-ink-muted">
                      % p.a.
                    </span>
                  </div>
                ) : (
                  <div
                    className={`h-10 w-full px-3.5 rounded-lg border flex items-center justify-between gap-2 ${
                      isPenal
                        ? "border-crimson-line bg-crimson-soft/60"
                        : "border-line bg-soft-blue/50"
                    }`}
                  >
                    <span
                      className={`num text-sm font-semibold ${
                        isPenal ? "text-crimson" : "text-ink"
                      }`}
                    >
                      {formatRate(resolvedStartRate)}
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted truncate">
                      {isPenal
                        ? "Penal"
                        : policy.isFixedByPolicy
                        ? "Policy"
                        : startPeriod
                        ? "By date"
                        : "Fallback"}
                    </span>
                  </div>
                )}
              </div>

              <div className="relative">
                <input
                  id="tenure-input"
                  aria-label="Repayment tenure in months"
                  type="number"
                  value={tenure}
                  onChange={(e) => setTenure(e.target.value)}
                  className="field-control num no-spinner w-full pl-3.5 pr-10 rounded-lg text-sm font-medium"
                />
                <span className="num pointer-events-none absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-ink-muted">
                  mo
                </span>
              </div>
            </div>

            {needsFallbackRate && (
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-amber">
                <span>Prior to {policy.earliestDateLabel}; fallback ROI:</span>
                <input
                  id="interest-rate-input"
                  type="number"
                  step="any"
                  aria-label="Fallback interest rate prior to schedule start"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="num no-spinner w-20 h-8 px-2 text-right rounded-md border border-amber-line bg-surface text-ink text-xs font-medium focus:outline-none focus:border-amber"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {TENURE_PRESETS.map((m) => {
                const active = Number(tenure) === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTenure(m)}
                    className={`num h-7 px-2.5 rounded-md text-xs font-medium border transition-colors ${
                      active
                        ? "border-royal bg-soft-blue text-indigo font-semibold"
                        : "border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong"
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-subtle px-3 py-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-secondary">
                  Extend tenure until loan is cleared
                </div>
                <p className="text-[11px] text-ink-muted leading-snug">
                  {extendTenure
                    ? "Extra months are added while any amount is still owed."
                    : "The schedule ends at the selected tenure."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={extendTenure}
                aria-label="Extend tenure until loan is cleared"
                onClick={onToggleExtension}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                  extendTenure
                    ? "bg-royal border-royal"
                    : "bg-surface-alt border-line-strong"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                    extendTenure ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Dates Section (Side-by-side on desktop for spacious scanning) */}
          <div className="pt-4 border-t border-line grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 min-h-[20px]">
                <label
                  htmlFor={applicationDateEnabled ? "application-date-input" : undefined}
                  className="text-xs font-medium text-ink-secondary"
                >
                  Application Date
                </label>
                <button
                  type="button"
                  role="switch"
                  aria-checked={applicationDateEnabled}
                  aria-label={
                    applicationDateEnabled
                      ? "Disable Application Date"
                      : "Enable Application Date"
                  }
                  onClick={() => setApplicationDateEnabled((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 focus:outline-none group shrink-0"
                >
                  <span
                    className={`text-[11px] font-semibold transition-colors ${
                      applicationDateEnabled ? "text-indigo" : "text-ink-muted"
                    }`}
                  >
                    {applicationDateEnabled ? "Enabled" : "Disabled"}
                  </span>
                  <span
                    className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors ${
                      applicationDateEnabled
                        ? "bg-royal border-royal"
                        : "bg-surface-alt border-line-strong"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                        applicationDateEnabled ? "translate-x-4" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              </div>

              {applicationDateEnabled ? (
                <input
                  id="application-date-input"
                  type="date"
                  value={applicationDate}
                  onChange={(e) => setApplicationDate(e.target.value)}
                  className="field-control num w-full px-3 rounded-lg text-[13px] font-medium"
                />
              ) : (
                <p className="rounded-lg border border-dashed border-line bg-surface-subtle px-3 py-2 text-[11px] text-ink-muted leading-snug">
                  Optional · Revised application-date eligibility off; standard periodic rules apply.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center mb-1.5 min-h-[20px]">
                <label
                  htmlFor="start-month-input"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  EMI start date
                </label>
              </div>
              <input
                id="start-month-input"
                type="date"
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
                className="field-control num w-full px-3 rounded-lg text-[13px] font-medium"
              />
            </div>
          </div>

          {/* Highlighted Policy Note */}
          <div
            className={`rounded-r-lg border-l-[3px] px-3.5 py-2.5 text-xs leading-relaxed ${
              isPenal
                ? "border-l-crimson bg-crimson-soft/45"
                : "border-l-royal bg-soft-blue/55"
            }`}
          >
            <div
              className={`font-semibold mb-0.5 ${
                isPenal ? "text-crimson" : "text-indigo"
              }`}
            >
              {policy.shortRuleLabel}
            </div>
            <p className="text-ink-secondary">{policy.reason}</p>
          </div>
        </div>

        {/* Highlighted Estimated EMI + Prominent Primary Action */}
        <div className="space-y-3 pt-4 border-t border-line">
          <div className="flex items-center justify-between gap-4 rounded-lg bg-soft-blue/70 border border-powder-blue px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-indigo">
                Estimated base EMI
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                {policy.badgeLabel} · {formatRate(resolvedStartRate)} p.a.
              </div>
            </div>
            <span className="num text-xl font-bold text-indigo whitespace-nowrap">
              {Number.isFinite(previewEMI) && previewEMI > 0
                ? formatINR(previewEMI)
                : "—"}
              <span className="text-xs text-ink-muted font-medium"> / mo</span>
            </span>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-crimson text-center">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full h-12 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-royal hover:bg-royal-hover text-white text-[15px] font-semibold transition-colors shadow-sm"
          >
            <RefreshIcon className="w-4 h-4" />
            Generate EMI Schedule
          </button>

          {isDirty && (
            <p className="text-xs text-amber text-center">
              Parameters updated — regenerate to refresh the schedule.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
