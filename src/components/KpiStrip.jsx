import {
  formatDateReadable,
  formatExportTimestamp,
  formatINR,
  formatRate,
} from "../utils/loanMath";
import { BrandMark } from "./Icons";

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
  activeView = "scheduler",
  statementRef,
  exportSummary,
}) {
  const isPenal = policy?.isPenal;
  const isOutstandingView = activeView === "outstanding";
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
  const generatedTimestamp = formatExportTimestamp(new Date());
  const printRoiLabel = isPenal
    ? "11.00% (Penal flat)"
    : autoPeriodicRate
    ? rateSummaryLabel || formatRate(interestRate)
    : `${interestRate || 0}%`;
  const printTotalOS = exportSummary ? exportSummary.closingTotalOS : lastBalance;
  const printInterestDue = exportSummary ? exportSummary.closingInterestDue : 0;
  const printRowCount = exportSummary ? exportSummary.rowCount : filteredCount;

  const kpis = [
    {
      label: "Sanctioned amount",
      value: formatINR(loanAmount),
      sub: "Principal facility",
      tone: "default",
    },
    {
      label: "Monthly EMI",
      value: formatINR(originalEMI),
      sub: "Reducing balance",
      tone: "default",
    },
    {
      label: "Interest due",
      value: formatINR(totalOverdue),
      sub: totalOverdue > 0 ? "Cumulative arrears" : "No arrears",
      tone: totalOverdue > 0 ? "crimson" : "muted",
      alert: totalOverdue > 0,
    },
    {
      label: "Interest rate",
      value: isPenal
        ? formatRate(policy.fixedRate)
        : autoPeriodicRate
        ? rateSummaryLabel || formatRate(interestRate)
        : `${interestRate || 0}%`,
      sub: isPenal
        ? "Penal flat override"
        : autoPeriodicRate
        ? rateSummarySub || policy?.badgeLabel || "Auto periodic"
        : "Fixed per annum",
      tone: isPenal ? "crimson" : "accent",
      alert: Boolean(isPenal),
    },
    {
      label: "EMI start date",
      value: formatDateReadable(startMonth),
      sub: `${tenure || 0} months tenure`,
      tone: "text",
    },
    {
      label: "Outstanding",
      value: formatINR(lastBalance),
      sub: isFiltered ? `Filtered (${filteredCount}/${scheduleCount})` : "Closing total O/S",
      tone: "default",
    },
  ];

  return (
    <section className="animate-fade-up mb-8 print:mb-2">
      {/* Print-Only Institutional Letterhead & Compact Loan Summary Grid */}
      <div className="print-only">
        <div className="flex items-center justify-between pb-2 border-b-[1.5px] border-sky-primary">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-7 h-7 shrink-0" />
            <div>
              <p className="font-heading text-[13pt] font-bold text-ink leading-none">
                Meridian Ledger
              </p>
              <p className="text-[7.8pt] text-ink-muted leading-tight mt-0.5">
                {isOutstandingView
                  ? "Outstanding Balance Statement"
                  : "Loan Account Statement"}
                {isPenal ? "  ·  Penal Case (11.00% flat)" : ""}
              </p>
            </div>
          </div>
          <div className="text-right text-[7.3pt] text-ink-secondary num leading-snug">
            {statementRef && (
              <div className="font-semibold text-ink">Ref: {statementRef}</div>
            )}
            <div>Generated: {generatedTimestamp}</div>
            <div>Records included: {printRowCount}</div>
          </div>
        </div>

        {/* 2 × 5 Compact Loan Summary matching PDF export */}
        <div className="mt-2 rounded border border-line bg-surface-subtle overflow-hidden">
          <div className="grid grid-cols-5 divide-x divide-line border-b border-line">
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Loan category</div>
              <div className="text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {policy?.categoryLabel || "—"}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Subcategory</div>
              <div className="text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {policy?.subcategoryLabel || "N/A"}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Classification</div>
              <div
                className={`text-[7.9pt] font-semibold leading-tight mt-0.5 ${
                  isPenal ? "text-crimson" : "text-ink"
                }`}
              >
                {isPenal ? "Penal Case" : "Normal Case"}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Sanctioned amount</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {formatINR(loanAmount)}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Applicable ROI</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {printRoiLabel}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-5 divide-x divide-line">
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Application date</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {applicationDate ? formatDateReadable(applicationDate) : "—"}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Loan sanctioned date</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {loanStartDate ? formatDateReadable(loanStartDate) : "—"}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">EMI start date</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {formatDateReadable(startMonth)}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Base monthly EMI</div>
              <div className="num text-[7.9pt] font-semibold text-ink leading-tight mt-0.5">
                {formatINR(originalEMI)}
              </div>
            </div>
            <div className="px-2 py-1">
              <div className="text-[6.2pt] text-ink-muted leading-tight">Total O/S</div>
              <div
                className={`num text-[7.9pt] font-semibold leading-tight mt-0.5 ${
                  printInterestDue > 0 ? "text-crimson" : "text-ink"
                }`}
              >
                {formatINR(printTotalOS)}
              </div>
            </div>
          </div>
        </div>
        <p className="text-[6.8pt] text-ink-muted mt-1 mb-1">
          All monetary amounts are expressed in Indian Rupees (INR). Showing {printRowCount} chronological {printRowCount === 1 ? "record" : "records"}.
        </p>
      </div>

      {/* Open Editorial Statement Header (no boxed outer card) */}
      <div className="print-hidden flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-muted mb-2">
            <span>{policy ? policy.classificationLabel : "Account statement"}</span>
            <span className="text-line-strong">·</span>
            <span className="num">As of {statementDate}</span>
            {isPenal && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-crimson-soft text-crimson border border-crimson-line text-[11px] font-semibold">
                Penal · 11.00% flat
              </span>
            )}
            {isFiltered && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-soft-blue text-ink border border-powder-blue text-[11px] font-medium">
                Filtered: {filteredCount} of {scheduleCount}
              </span>
            )}
          </div>
          <h1 className="font-heading text-3xl sm:text-[34px] leading-[1.15] text-ink font-semibold">
            Loan Account Statement
          </h1>
          <p className="mt-2 text-sm text-ink-muted max-w-2xl leading-relaxed">
            Reducing-balance servicing overview with historical rate policies, inline schedule adjustments, and month-wise balance tracking.
          </p>
        </div>

        {/* Unboxed Executive Closing Figure */}
        <div className="shrink-0 lg:text-right min-w-[240px]">
          <div className="flex items-center lg:justify-end gap-2 text-xs font-medium text-ink-muted mb-1">
            <span>Total outstanding</span>
            {isFiltered && <span className="text-ink-secondary">(filtered)</span>}
          </div>
          <div
            className={`num text-3xl sm:text-[36px] font-semibold leading-none ${
              totalOverdue > 0 ? "text-crimson" : "text-ink"
            }`}
          >
            {formatINR(lastBalance)}
          </div>
          <div className="mt-3 w-full lg:w-56 lg:ml-auto space-y-1.5">
            <div className="flex items-center justify-between gap-4 text-[12px] text-ink-muted num">
              <span>Principal repaid</span>
              <span className="font-semibold text-ink">{paidProgress}%</span>
            </div>
            <div className="h-[3px] w-full rounded-full bg-soft-blue overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  totalOverdue > 0 ? "bg-crimson" : "bg-sky-primary"
                }`}
                style={{ width: `${paidProgress}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Seamless Hairline-Divided Metric Band (Open Sheet Composition) */}
      <div className="print-hidden border-y border-line glass-card rounded-xl lg:rounded-none lg:border-x-0 lg:bg-transparent lg:backdrop-blur-none lg:shadow-none">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y lg:divide-y-0 divide-x divide-line">
          {kpis.map((kpi, idx) => (
            <div
              key={kpi.label}
              className={`relative py-5 flex flex-col justify-between gap-2 ${
                idx === 0 ? "px-4 lg:pl-0 lg:pr-5" : idx === kpis.length - 1 ? "px-4 lg:pl-5 lg:pr-0" : "px-4 lg:px-5"
              } ${kpi.alert ? "bg-crimson-soft/30 lg:bg-transparent" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  {kpi.label}
                </span>
                {kpi.alert && (
                  <span className="w-1.5 h-1.5 rounded-full bg-crimson shrink-0 print-hidden" />
                )}
              </div>

              <div
                className={`num leading-tight font-semibold ${
                  kpi.tone === "text"
                    ? "text-[17px] text-ink"
                    : kpi.tone === "accent" && String(kpi.value).includes("–")
                    ? "text-[16px] text-ink"
                    : kpi.tone === "crimson"
                    ? "text-[22px] text-crimson"
                    : kpi.tone === "muted"
                    ? "text-[22px] text-ink-secondary"
                    : "text-[22px] text-ink"
                }`}
              >
                {kpi.value}
              </div>

              <span className="text-xs text-ink-muted truncate">
                {kpi.sub}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
