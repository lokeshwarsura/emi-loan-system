import { formatDateReadable, formatINR, formatRate } from "../utils/loanMath";

export default function KpiStrip({
  loanAmount,
  interestRate,
  autoPeriodicRate,
  rateSummaryLabel,
  rateSummarySub,
  policy,
  applicationDate,
  loanStartDate,
  tenure,
  startMonth,
  originalEMI,
  totalOverdue,
  lastBalance,
  scheduleCount,
  filteredCount,
}) {
  const isPenal = policy?.isPenal;
  const isFiltered = scheduleCount > 0 && filteredCount < scheduleCount;
  const principalNum = Number(loanAmount) || 0;
  const paidProgress =
    principalNum > 0
      ? Math.max(0, Math.min(100, Math.round(((principalNum - lastBalance) / principalNum) * 100)))
      : 0;

  const statementDate = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const kpis = [
    {
      label: "Sanctioned Amount",
      value: formatINR(loanAmount),
      sub: "Principal Facility",
      tone: "default",
    },
    {
      label: "Base Monthly EMI",
      value: formatINR(originalEMI),
      sub: "Reducing Balance",
      tone: "default",
    },
    {
      label: "Interest Due",
      value: formatINR(totalOverdue),
      sub: totalOverdue > 0 ? "Cumulative Arrears" : "No Arrears",
      tone: totalOverdue > 0 ? "crimson" : "muted",
      alert: totalOverdue > 0,
    },
    {
      label: "Rate of Interest",
      value: isPenal
        ? formatRate(policy.fixedRate)
        : autoPeriodicRate
        ? rateSummaryLabel || formatRate(interestRate)
        : `${interestRate || 0}%`,
      sub: isPenal
        ? "Penal Flat Override"
        : autoPeriodicRate
        ? rateSummarySub || policy?.badgeLabel || "Auto Periodic"
        : "Per Annum",
      tone: isPenal ? "crimson" : "brass",
      alert: Boolean(isPenal),
    },
    {
      label: "EMI Start",
      value: formatDateReadable(startMonth),
      sub: `${tenure || 0} Months Tenure`,
      tone: "text",
    },
    {
      label: "Outstanding",
      value: formatINR(lastBalance),
      sub: isFiltered ? `Filtered (${filteredCount}/${scheduleCount})` : "Total O/S Closing",
      tone: "accent",
    },
  ];

  return (
    <section className="animate-fade-up mb-6">
      {/* Print-Only Institutional Letterhead */}
      <div className="print-only mb-4 pb-3 border-b-2 border-ink">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-ink-muted font-semibold">
              Meridian Ledger · Institutional Loan Servicing
            </p>
            <h1 className="font-display text-3xl text-ink mt-0.5">
              Loan Account Statement
            </h1>
            {policy && (
              <div className="text-[11px] text-ink-secondary mt-0.5">
                {policy.classificationLabel}
                {isPenal ? " · PENAL CASE (11.00% FLAT)" : " · Normal Case"}
              </div>
            )}
          </div>
          <div className="text-right text-xs text-ink-secondary num">
            <div>Statement Date: {statementDate}</div>
            {applicationDate && (
              <div>Applied: {formatDateReadable(applicationDate)}</div>
            )}
            {loanStartDate && (
              <div>Loan Sanctioned: {formatDateReadable(loanStartDate)}</div>
            )}
            <div>Installments Shown: {filteredCount} of {scheduleCount}</div>
          </div>
        </div>
      </div>

      {/* Executive Hero Header */}
      <div className="print-hidden flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 mb-6 border-b border-line">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium mb-2">
            <span>{policy ? policy.classificationLabel : "Account Statement"}</span>
            <span className="text-line-strong">·</span>
            <span className="num">Ref {statementDate}</span>
            {isPenal && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-crimson-soft text-crimson border border-crimson-line text-[10px] tracking-[0.06em] font-semibold">
                Penal Case · 11.00% Flat
              </span>
            )}
            {isFiltered && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-soft text-amber border border-amber-line text-[10px] tracking-[0.06em] font-semibold">
                Filtered · {filteredCount}/{scheduleCount}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl leading-[1.2] text-ink font-semibold">
            Loan Account Statement
          </h1>
          <p className="mt-2 text-sm text-ink-muted max-w-2xl leading-relaxed">
            Reducing-balance amortization ledger with inline EMI revision, overdue interest
            carry-forward tracking, and instant statement exports.
          </p>
        </div>

        {/* Hero Closing Balance Glass Readout */}
        <div className="shrink-0 lg:text-right glass-card rounded-xl px-6 py-4 min-w-[260px]">
          <div className="flex items-center lg:justify-end gap-2 text-[11px] uppercase tracking-[0.1em] font-semibold text-ink-muted mb-1">
            <span>Total Outstanding</span>
            {isFiltered && <span className="text-amber">(Filtered)</span>}
          </div>
          <div
            className={`num text-3xl font-semibold leading-tight ${
              totalOverdue > 0 ? "text-crimson" : "text-ink"
            }`}
          >
            {formatINR(lastBalance)}
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-4 text-[11px] text-ink-muted num">
              <span>Principal Reduction</span>
              <span className="font-semibold text-ink">{paidProgress}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-soft-blue overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  totalOverdue > 0 ? "bg-crimson" : "bg-accent"
                }`}
                style={{ width: `${paidProgress}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 6-Column Glass KPI Summary Strip */}
      <div className="print-panel glass-card rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-line">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className={`relative px-4 py-4 sm:px-5 flex flex-col justify-between gap-2 transition-colors hover:bg-light-blue/50 ${
                kpi.alert ? "bg-crimson-soft/35" : ""
              }`}
            >
              {kpi.alert && (
                <span
                  className="absolute top-0 left-0 right-0 h-[2px] bg-crimson"
                  aria-hidden="true"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-ink-muted leading-tight">
                  {kpi.label}
                </span>
                {kpi.alert && (
                  <span className="relative flex h-2 w-2 shrink-0 print-hidden">
                    <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-crimson" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-crimson" />
                  </span>
                )}
              </div>

              <div
                className={`num leading-tight font-semibold ${
                  kpi.tone === "text"
                    ? "text-[16px] text-ink"
                    : kpi.tone === "brass" && String(kpi.value).includes("–")
                    ? "text-[15px] sm:text-[16px] text-accent"
                    : kpi.tone === "crimson"
                    ? "text-xl text-crimson"
                    : kpi.tone === "accent"
                    ? "text-xl text-accent"
                    : kpi.tone === "brass"
                    ? "text-xl text-accent"
                    : kpi.tone === "muted"
                    ? "text-xl text-ink-secondary"
                    : "text-xl text-ink"
                }`}
              >
                {kpi.value}
              </div>

              <span className="text-[11px] text-ink-muted truncate">
                {kpi.sub}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
