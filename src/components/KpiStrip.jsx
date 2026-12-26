import {
  formatDateReadable,
  formatExportTimestamp,
  formatINR,
  formatRate,
} from "../utils/loanMath";
import { BrandMark } from "./Icons";

export default function KpiStrip({
  section = "both",
  loanAmount,
  interestRate,
  autoPeriodicRate,
  rateSummaryLabel,
  rateSummarySub,
  policy,
  applicationDateEnabled = true,
  applicationDate,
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
  customerDetails = [],
}) {
  const isPenal = policy?.isPenal;
  const isOutstandingView = activeView === "outstanding";
  const isFiltered = scheduleCount > 0 && filteredCount < scheduleCount;
  const principalNum = Number(loanAmount) || 0;
  // Single source of truth: closing row of active statement (Balance + Interest Due = Total O/S)
  const displayClosingBalance = exportSummary
    ? exportSummary.closingBalance
    : lastBalance;
  const displayInterestDue = exportSummary
    ? exportSummary.closingInterestDue
    : totalOverdue;
  const displayTotalOS = exportSummary
    ? exportSummary.closingTotalOS
    : lastBalance;
  const paidProgress =
    principalNum > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((principalNum - displayClosingBalance) / principalNum) * 100)
          )
        )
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
      value: formatINR(displayInterestDue),
      sub: displayInterestDue > 0 ? "Closing arrears" : "No arrears",
      tone: displayInterestDue > 0 ? "crimson" : "muted",
      alert: displayInterestDue > 0,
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
      value: formatINR(displayTotalOS),
      sub:
        !isOutstandingView && isFiltered
          ? `Filtered (${filteredCount}/${scheduleCount})`
          : "Closing total O/S",
      tone: displayInterestDue > 0 ? "crimson" : "default",
    },
  ];

  const safeRef =
    statementRef && /^[A-Za-z0-9-]+$/.test(statementRef) ? statementRef : "";

  const showPrintHeader = section === "both" || section === "printHeader";
  const showOverview = section === "both" || section === "overview";

  return (
    <>
      {showPrintHeader && (
        <section className="print-only print:mb-2">
          {/* Dynamic Statement Reference in A4 Portrait Print Footer */}
          {safeRef && (
            <style>{`@media print { @page { @bottom-center { content: "Ref: ${safeRef}"; font-family: "Inter", system-ui, sans-serif; font-size: 6.5pt; color: #718096; } } }`}</style>
          )}

          {/* Print-Only Institutional Letterhead & Compact Loan Summary Grid */}
          <div>
            <div className="flex items-center justify-between gap-3 pb-2 border-b-[1.5px] border-royal">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark className="w-7 h-7 shrink-0" />
                <div className="min-w-0">
                  <p className="font-heading text-[12pt] font-bold text-indigo leading-none">
                    Loan Outstanding Statement
                  </p>
                  <p className="text-[7.2pt] text-ink-muted leading-tight mt-0.5">
                    {isOutstandingView
                      ? "Outstanding Balance Statement"
                      : "Loan Account Statement"}
                    {isPenal ? "  ·  Penal Case (11.00% flat)" : ""}
                  </p>
                </div>
              </div>
              <div className="text-right text-[6.9pt] text-ink-secondary num leading-snug shrink-0">
                {statementRef && (
                  <div className="font-semibold text-ink">Ref: {statementRef}</div>
                )}
                <div>Generated: {generatedTimestamp}</div>
                <div>Records included: {printRowCount}</div>
              </div>
            </div>

            {/* Optional Customer Information (only populated Title + Value fields print) */}
            {customerDetails.length > 0 && (
              <div className="mt-2 rounded border border-powder-blue bg-surface-subtle px-2.5 py-1.5 border-l-[3px] border-l-sky-primary">
                <div className="text-[6.2pt] font-bold tracking-wider text-ink-muted uppercase mb-1">
                  Member Details
                </div>
                <div className="grid grid-cols-3 gap-x-4 gap-y-1">
                  {customerDetails.map((detail) => (
                    <div key={detail.id} className="min-w-0">
                      <div className="text-[6pt] text-ink-muted leading-tight break-words">
                        {detail.title}
                      </div>
                      <div className="text-[7.8pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                        {detail.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2 × 5 Compact Loan Summary (fits cleanly across 194mm A4 Portrait width) */}
            <div className="mt-2 rounded border border-line bg-surface-subtle overflow-hidden">
              <div className="grid grid-cols-5 divide-x divide-line border-b border-line">
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Loan category</div>
                  <div className="text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {policy?.categoryLabel || "—"}
                  </div>
                </div>
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Subcategory</div>
                  <div className="text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {policy?.subcategoryLabel || "N/A"}
                  </div>
                </div>
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Classification</div>
                  <div
                    className={`text-[7.2pt] font-semibold leading-tight mt-0.5 break-words ${
                      isPenal ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {isPenal ? "Penal Case" : "Normal Case"}
                  </div>
                </div>
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Sanctioned amount</div>
                  <div className="num text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {formatINR(loanAmount)}
                  </div>
                </div>
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Applicable ROI</div>
                  <div className="num text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {printRoiLabel}
                  </div>
                </div>
              </div>
              <div
                className={`grid divide-x divide-line ${
                  applicationDateEnabled ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                {applicationDateEnabled && (
                  <div className="px-1.5 py-1 min-w-0">
                    <div className="text-[5.8pt] text-ink-muted leading-tight">Application date</div>
                    <div className="num text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                      {applicationDate ? formatDateReadable(applicationDate) : "—"}
                    </div>
                  </div>
                )}
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">EMI start date</div>
                  <div className="num text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {formatDateReadable(startMonth)}
                  </div>
                </div>
                <div className="px-1.5 py-1 min-w-0">
                  <div className="text-[5.8pt] text-ink-muted leading-tight">Base monthly EMI</div>
                  <div className="num text-[7.2pt] font-semibold text-ink leading-tight mt-0.5 break-words">
                    {formatINR(originalEMI)}
                  </div>
                </div>
              </div>
            </div>
            <p className="text-[6.8pt] text-ink-muted mt-1 mb-1">
              All monetary amounts are expressed in Indian Rupees (INR). Showing {printRowCount} chronological {printRowCount === 1 ? "record" : "records"}.
            </p>
          </div>
        </section>
      )}

      {showOverview && (
        <section
          aria-label="Statement Overview Footer"
          className="print-hidden print-overview-footer animate-fade-up mt-8 pt-6 border-t border-line"
        >
          <div className="rounded-xl bg-surface border border-line border-t-[3px] border-t-royal shadow-ledger p-6">
            {/* Closing Overview Header + Highlighted Total Outstanding */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-line">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-muted mb-1.5">
                  <span className="text-indigo font-semibold uppercase tracking-wider text-[10px]">
                    Statement Overview
                  </span>
                  <span className="text-line-strong">·</span>
                  <span>{policy ? policy.classificationLabel : "Account statement"}</span>
                  <span className="text-line-strong">·</span>
                  <span className="num">As of {statementDate}</span>
                  {isPenal && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-crimson-soft text-crimson border border-crimson-line text-[11px] font-semibold">
                      Penal · 11.00% flat
                    </span>
                  )}
                  {!isOutstandingView && isFiltered && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-soft-blue text-indigo border border-powder-blue text-[11px] font-medium">
                      Filtered: {filteredCount} of {scheduleCount}
                    </span>
                  )}
                </div>
                <h2 className="font-heading text-2xl sm:text-[26px] leading-tight text-indigo font-semibold">
                  Loan Account Statement
                </h2>
                <p className="mt-1.5 text-sm text-ink-muted max-w-2xl leading-relaxed">
                  Reducing-balance servicing overview with historical rate policies, inline schedule adjustments, and month-wise balance tracking.
                </p>
              </div>

              {/* Highlighted Total Outstanding */}
              <div className="shrink-0 lg:text-right min-w-[230px]">
                <div className="flex items-center lg:justify-end gap-1.5 text-xs font-medium text-ink-muted mb-1">
                  <span>Total outstanding</span>
                  {!isOutstandingView && isFiltered && (
                    <span className="text-ink-secondary">(filtered)</span>
                  )}
                </div>
                <div
                  className={`num text-3xl sm:text-[32px] font-semibold leading-none ${
                    displayInterestDue > 0 ? "text-crimson" : "text-indigo"
                  }`}
                >
                  {formatINR(displayTotalOS)}
                </div>
                <div className="mt-2.5 w-full lg:w-52 lg:ml-auto space-y-1">
                  <div className="flex items-center justify-between gap-4 text-xs text-ink-muted num">
                    <span>Principal repaid</span>
                    <span className="font-semibold text-ink">{paidProgress}%</span>
                  </div>
                  <div className="h-[4px] w-full rounded-full bg-soft-blue overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ease-out ${
                        displayInterestDue > 0 ? "bg-crimson" : "bg-royal"
                      }`}
                      style={{ width: `${paidProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Balanced Six Overview Metric Cards */}
            <div className="mt-5 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {kpis.map((kpi) => (
                <div
                  key={kpi.label}
                  className={`rounded-lg border px-3.5 py-3 flex flex-col justify-between gap-1.5 ${
                    kpi.alert
                      ? "bg-crimson-soft/35 border-crimson-line"
                      : "bg-surface-subtle border-line"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-ink-muted">
                      {kpi.label}
                    </span>
                    {kpi.alert && (
                      <span className="w-1.5 h-1.5 rounded-full bg-crimson shrink-0" />
                    )}
                  </div>

                  <div
                    className={`num leading-tight font-semibold ${
                      kpi.tone === "text"
                        ? "text-[15px] text-ink"
                        : kpi.tone === "accent" && String(kpi.value).includes("–")
                        ? "text-[15px] text-indigo"
                        : kpi.tone === "accent"
                        ? "text-[19px] text-indigo"
                        : kpi.tone === "crimson"
                        ? "text-[19px] text-crimson"
                        : kpi.tone === "muted"
                        ? "text-[19px] text-ink-secondary"
                        : "text-[19px] text-ink"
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
      )}
    </>
  );
}
