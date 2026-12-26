import { useMemo } from "react";
import { formatINR } from "../utils/loanMath";
import { getPrintInstalmentCounts } from "../utils/printSummary";

/**
 * Financial Summary shared by EMI Scheduler and Outstanding Statement.
 * Renders exactly six engine-driven fields with no Interest Due display.
 * - showOnScreen=false (default): print-only block (used by EMI Scheduler).
 * - showOnScreen=true: visible on screen above Revised EMI and in print with the same A4 styling.
 */
export default function PrintFinancialSummary({
  rows,
  summary,
  showOnScreen = false,
}) {
  const counts = useMemo(() => getPrintInstalmentCounts(rows), [rows]);

  if (!showOnScreen) {
    return (
      <div className="print-only print-summary-block rounded border border-powder-blue bg-surface-subtle px-3 py-2 border-l-[3px] border-l-royal">
        <div className="text-[6.6pt] font-bold tracking-wider text-indigo uppercase mb-1.5">
          FINANCIAL SUMMARY
        </div>
        <div className="grid grid-cols-3 gap-x-4 gap-y-2 items-stretch">
          <div className="min-w-0">
            <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
              Total EMI Amount
            </div>
            <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
              {formatINR(summary.totalEMI)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
              Total Principal Amount Paid
            </div>
            <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
              {formatINR(summary.totalPrincipal)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
              Total Interest Paid
            </div>
            <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
              {formatINR(summary.totalInterestPaid)}
            </div>
          </div>

          <div className="min-w-0 pt-1.5 border-t border-line">
            <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
              Total Outstanding Balance
            </div>
            <div className="num text-[8.8pt] font-bold text-indigo leading-tight mt-0.5">
              {formatINR(summary.closingTotalOS)}
            </div>
          </div>

          <div className="min-w-0 rounded border border-paid-line bg-paid-soft px-2 py-1">
            <div className="text-[5.9pt] font-semibold text-paid leading-tight break-words">
              No. of Instalments Paid
            </div>
            <div className="num text-[8.8pt] font-bold text-paid leading-tight mt-0.5">
              {counts.paidCount}
            </div>
          </div>

          <div
            className={`min-w-0 rounded border px-2 py-1 ${
              counts.notPaidCount > 0
                ? "border-crimson-line bg-crimson-soft"
                : "border-line bg-surface"
            }`}
          >
            <div
              className={`text-[5.9pt] font-semibold leading-tight break-words ${
                counts.notPaidCount > 0 ? "text-crimson" : "text-ink-muted"
              }`}
            >
              No. of Instalments Not Paid
            </div>
            <div
              className={`num text-[8.8pt] font-bold leading-tight mt-0.5 ${
                counts.notPaidCount > 0 ? "text-crimson" : "text-ink"
              }`}
            >
              {counts.notPaidCount}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Financial Summary"
      className="print-summary-block mt-6 rounded-xl bg-surface border border-line border-t-[3px] border-t-royal shadow-ledger p-6 print:rounded print:border-powder-blue print:border-t print:border-t-powder-blue print:border-l-[3px] print:border-l-royal print:bg-surface-subtle print:px-3 print:py-2 print:shadow-none"
    >
      <h2 className="font-heading text-xs font-bold tracking-wider text-indigo uppercase pb-3 mb-4 border-b border-line print:text-[6.6pt] print:pb-0 print:mb-1.5 print:border-b-0">
        FINANCIAL SUMMARY
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch print:grid-cols-3 print:gap-x-4 print:gap-y-2">
        <div className="min-w-0 rounded-lg border border-line bg-surface-subtle px-4 py-3 print:rounded-none print:border-0 print:bg-transparent print:p-0">
          <div className="text-xs font-medium text-ink-muted leading-tight break-words print:text-[5.9pt] print:font-normal">
            Total EMI Amount
          </div>
          <div className="num text-xl font-bold text-ink leading-tight mt-1 print:text-[8.2pt] print:mt-0.5">
            {formatINR(summary.totalEMI)}
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-line bg-surface-subtle px-4 py-3 print:rounded-none print:border-0 print:bg-transparent print:p-0">
          <div className="text-xs font-medium text-ink-muted leading-tight break-words print:text-[5.9pt] print:font-normal">
            Total Principal Amount Paid
          </div>
          <div className="num text-xl font-bold text-ink leading-tight mt-1 print:text-[8.2pt] print:mt-0.5">
            {formatINR(summary.totalPrincipal)}
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-line bg-surface-subtle px-4 py-3 print:rounded-none print:border-0 print:bg-transparent print:p-0">
          <div className="text-xs font-medium text-ink-muted leading-tight break-words print:text-[5.9pt] print:font-normal">
            Total Interest Paid
          </div>
          <div className="num text-xl font-bold text-ink leading-tight mt-1 print:text-[8.2pt] print:mt-0.5">
            {formatINR(summary.totalInterestPaid)}
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-powder-blue bg-soft-blue/70 px-4 py-3 print:rounded-none print:border-0 print:border-t print:border-line print:bg-transparent print:px-0 print:pb-0 print:pt-1.5">
          <div className="text-xs font-semibold text-indigo leading-tight break-words print:text-[5.9pt] print:font-normal print:text-ink-muted">
            Total Outstanding Balance
          </div>
          <div className="num text-xl font-bold text-indigo leading-tight mt-1 print:text-[8.8pt] print:mt-0.5">
            {formatINR(summary.closingTotalOS)}
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-paid-line bg-paid-soft px-4 py-3 print:rounded print:px-2 print:py-1">
          <div className="text-xs font-semibold text-paid leading-tight break-words print:text-[5.9pt]">
            No. of Instalments Paid
          </div>
          <div className="num text-xl font-bold text-paid leading-tight mt-1 print:text-[8.8pt] print:mt-0.5">
            {counts.paidCount}
          </div>
        </div>

        <div
          className={`min-w-0 rounded-lg border px-4 py-3 print:rounded print:px-2 print:py-1 ${
            counts.notPaidCount > 0
              ? "border-crimson-line bg-crimson-soft"
              : "border-line bg-surface"
          }`}
        >
          <div
            className={`text-xs font-semibold leading-tight break-words print:text-[5.9pt] ${
              counts.notPaidCount > 0 ? "text-crimson" : "text-ink-muted"
            }`}
          >
            No. of Instalments Not Paid
          </div>
          <div
            className={`num text-xl font-bold leading-tight mt-1 print:text-[8.8pt] print:mt-0.5 ${
              counts.notPaidCount > 0 ? "text-crimson" : "text-ink"
            }`}
          >
            {counts.notPaidCount}
          </div>
        </div>
      </div>
    </section>
  );
}
