import { useMemo, useState } from "react";
import { computeStatementSummary, formatINR, formatRate } from "../utils/loanMath";
import { AlertDotIcon, RotateCcwIcon } from "./Icons";

const STATUS_STYLES = {
  Paid: "bg-paid-soft text-paid border-paid-line focus:border-paid focus:ring-paid/20",
  Pending: "bg-amber-soft text-amber border-amber-line focus:border-amber focus:ring-amber/20",
  Overdue: "bg-crimson-soft text-crimson border-crimson-line focus:border-crimson focus:ring-crimson/20",
  "No Payment": "bg-neutral-status-soft text-neutral-status border-neutral-status-line focus:border-neutral-status focus:ring-neutral-status/20",
};

export default function ScheduleTable({
  schedule,
  filteredSchedule,
  originalEMI,
  lastBalance,
  policy,
  manualStatuses = {},
  onUpdateEMI,
  onStatusChange,
  onResetFilters,
  onGenerate,
}) {
  const [compact, setCompact] = useState(false);

  const statementSummary = useMemo(
    () => computeStatementSummary(filteredSchedule),
    [filteredSchedule]
  );

  const cellPad = compact ? "px-4 py-2.5" : "px-4 py-3.5";
  const closingInterestDue = statementSummary.closingInterestDue;
  const closingBalance = statementSummary.closingBalance;
  const closingTotalOS = statementSummary.closingTotalOS || lastBalance;

  return (
    <section className="bg-surface">
      {/* Ledger Title Bar */}
      <div className="print-hidden px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[15px] font-semibold text-ink flex items-center gap-2.5">
            <span>Amortization ledger</span>
            <span className="num text-xs font-normal text-ink-muted">
              {filteredSchedule.length} {filteredSchedule.length === 1 ? "row" : "rows"}
            </span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Edit any EMI or payment status inline to recalculate subsequent balances automatically.
          </p>
        </div>

        {/* Clean Density Switcher */}
        <div className="inline-flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => setCompact(false)}
            className={`pb-0.5 border-b transition-colors ${
              !compact
                ? "border-royal text-indigo font-semibold"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Comfortable
          </button>
          <button
            type="button"
            onClick={() => setCompact(true)}
            className={`pb-0.5 border-b transition-colors ${
              compact
                ? "border-royal text-indigo font-semibold"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Compact
          </button>
        </div>
      </div>

      {/* Empty States */}
      {schedule.length === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-ink mb-1">No EMI schedule generated yet</p>
          <p className="text-xs text-ink-muted mb-5">
            Configure your loan terms above and generate your amortization ledger.
          </p>
          <button
            type="button"
            onClick={onGenerate}
            className="h-10 inline-flex items-center px-5 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold transition-colors"
          >
            Generate EMI Schedule
          </button>
        </div>
      ) : filteredSchedule.length === 0 ? (
        <div className="p-12 text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-soft-blue text-ink-secondary mb-3">
            <AlertDotIcon className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-ink mb-1">No installments match your active filters</p>
          <p className="text-xs text-ink-muted mb-5">
            Widen the date range or clear specific month selections.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg border border-line bg-surface hover:bg-soft-blue/70 text-xs font-semibold text-ink transition-colors"
          >
            <RotateCcwIcon className="w-3.5 h-3.5" />
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <div className="print-scroll-reset overflow-x-auto max-h-[640px] overflow-y-auto ledger-scroll">
            <table className="print-table print-table-scheduler min-w-[1080px] w-full border-collapse text-left">
              <thead>
                <tr className="bg-surface-alt border-b border-line text-[11px] font-semibold text-ink-muted">
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-center whitespace-nowrap">
                    Sl. No
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-left whitespace-nowrap">
                    Month
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-3 py-3 text-right whitespace-nowrap">
                    ROI
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Opening balance
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap w-32">
                    EMI
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Principal
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Interest
                  </th>
                  <th
                    title="Unpaid or carried-forward interest arrears included in Total O/S (Balance + Interest due)"
                    className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap"
                  >
                    Interest due
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Balance
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Total O/S
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-center whitespace-nowrap w-40">
                    Payment status
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {filteredSchedule.map((row, displayIndex) => {
                  const actualIndex = schedule.findIndex(
                    (item) => item.id === row.id
                  );
                  const isOverdue = row.status === "Overdue";
                  const isNoPayment = row.status === "No Payment";
                  const isPending = row.status === "Pending";
                  const ym = row.emiDate ? row.emiDate.slice(0, 7) : "";
                  const isManualStatus =
                    ym && Object.prototype.hasOwnProperty.call(manualStatuses, ym);
                  const baselineEMI = row.scheduledEMI ?? originalEMI;
                  const isModifiedEMI = baselineEMI > 0 && row.emi !== baselineEMI;
                  const principalShare =
                    row.emi > 0
                      ? Math.max(0, Math.min(100, (row.principal / row.emi) * 100))
                      : 0;

                  return (
                    <tr
                      key={row.id}
                      className={`group transition-colors ${
                        isOverdue
                          ? "bg-crimson-soft/35 hover:bg-crimson-soft/50"
                          : isPending
                          ? "bg-amber-soft/35 hover:bg-amber-soft/50"
                          : isNoPayment
                          ? "bg-neutral-status-soft/60 hover:bg-soft-blue/50"
                          : "bg-surface hover:bg-soft-blue/45"
                      }`}
                    >
                      <td
                        className={`${cellPad} text-center num text-xs text-ink-muted border-l-2 ${
                          isOverdue
                            ? "border-l-crimson"
                            : isPending
                            ? "border-l-amber"
                            : isNoPayment
                            ? "border-l-neutral-status-line"
                            : "border-l-transparent"
                        }`}
                      >
                        {String(displayIndex + 1).padStart(2, "0")}
                      </td>

                      <td className={`${cellPad} whitespace-nowrap`}>
                        <div className="flex items-center gap-2">
                          <span className="num text-[13px] font-medium text-ink">
                            {row.month}
                          </span>
                          {isModifiedEMI && (
                            <span
                              title={`Custom EMI (Scheduled: ${formatINR(baselineEMI)})`}
                              className="print-hidden w-1.5 h-1.5 rounded-full bg-sky-primary shrink-0"
                            />
                          )}
                        </div>
                      </td>

                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex flex-col items-end">
                          <span
                            title={
                              policy?.isPenal
                                ? `Penal Case flat rate (${formatRate(row.interestRate)})`
                                : row.rateChanged
                                ? `Rate reset: ${formatRate(row.prevInterestRate)} → ${formatRate(row.interestRate)}`
                                : policy?.isFixedByPolicy
                                ? `${policy.badgeLabel} (${formatRate(row.interestRate)})`
                                : `Applicable rate for ${row.month}`
                            }
                            className={`num text-[13px] ${
                              policy?.isPenal
                                ? "text-crimson font-semibold"
                                : row.rateChanged
                                ? "text-ink font-semibold"
                                : "text-ink-secondary"
                            }`}
                          >
                            {row.interestRate !== undefined
                              ? formatRate(row.interestRate)
                              : "—"}
                          </span>
                          {policy?.isPenal ? (
                            <span className="print-hidden text-[10px] font-medium text-crimson leading-none mt-0.5">
                              Penal
                            </span>
                          ) : row.rateChanged ? (
                            <span className="print-hidden text-[10px] font-medium text-accent leading-none mt-0.5">
                              Reset
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className={`${cellPad} text-right num text-[13px] text-ink-secondary whitespace-nowrap`}>
                        {formatINR(row.openingBalance)}
                      </td>

                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isModifiedEMI && (
                            <button
                              type="button"
                              onClick={() => onUpdateEMI(actualIndex, baselineEMI)}
                              title={`Restore scheduled EMI (${formatINR(baselineEMI)})`}
                              className="print-hidden opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-ink-muted hover:text-ink hover:bg-soft-blue transition-all"
                            >
                              <RotateCcwIcon className="w-3 h-3" />
                            </button>
                          )}
                          <div className="relative inline-flex items-center">
                            <span className="print-hidden num pointer-events-none absolute inset-y-0 left-0 pl-2 flex items-center text-[11px] text-ink-muted">
                              ₹
                            </span>
                            <input
                              type="number"
                              aria-label={`EMI for ${row.month}`}
                              value={row.emi}
                              onChange={(e) => onUpdateEMI(actualIndex, e.target.value)}
                              className={`num no-spinner w-[90px] h-8 pl-4 pr-2 text-right text-[13px] font-medium rounded-md border transition-all focus:outline-none focus:ring-2 ${
                                isModifiedEMI
                                  ? "border-sky-primary bg-soft-blue/60 text-ink focus:ring-sky-primary/25"
                                  : "border-line bg-surface hover:border-line-strong text-ink focus:border-sky-primary focus:ring-sky-primary/20"
                              }`}
                            />
                          </div>
                          <span className="print-cell-text num text-[13px] font-medium text-ink">
                            {formatINR(row.emi)}
                          </span>
                        </div>
                      </td>

                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex flex-col items-end">
                          <span className="num text-[13px] font-medium text-ink">
                            {formatINR(row.principal)}
                          </span>
                          <span className="print-hidden mt-1 h-[2px] w-14 rounded-full bg-surface-alt overflow-hidden">
                            <span
                              className="block h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${principalShare}%`,
                                backgroundColor: "rgb(var(--color-sky-primary))",
                              }}
                            />
                          </span>
                        </div>
                      </td>

                      <td className={`${cellPad} text-right num text-[13px] text-ink-secondary whitespace-nowrap`}>
                        {formatINR(row.interest)}
                      </td>

                      <td
                        className={`${cellPad} text-right num text-[13px] whitespace-nowrap ${
                          row.interestDue > 0 ? "bg-crimson-soft/30" : ""
                        }`}
                      >
                        {row.interestDue > 0 ? (
                          <div
                            className="inline-flex flex-col items-end"
                            title={
                              row.status === "Paid" && row.carryForwardDue > 0
                                ? `Brought-forward interest due (${formatINR(row.carryForwardDue)}) settled from this EMI`
                                : row.carryForwardDue > 0
                                ? `Brought forward ${formatINR(row.carryForwardDue)} + current month interest ${formatINR(row.interest)}`
                                : `Unpaid interest for ${row.month}: ${formatINR(row.interestDue)}`
                            }
                          >
                            <span className="font-semibold text-crimson">
                              {formatINR(row.interestDue)}
                            </span>
                            <span className="print-hidden text-[10px] font-medium text-crimson/80 leading-none mt-0.5">
                              {row.status === "Paid" && row.carryForwardDue > 0
                                ? "B/F settled"
                                : row.carryForwardDue > 0
                                ? `B/F ${formatINR(row.carryForwardDue)}`
                                : "Unpaid int."}
                            </span>
                          </div>
                        ) : (
                          <span
                            title="No unpaid interest due for this installment"
                            className="text-ink-muted"
                          >
                            {formatINR(0)}
                          </span>
                        )}
                      </td>

                      <td className={`${cellPad} text-right num text-[13px] text-ink-secondary whitespace-nowrap`}>
                        {formatINR(row.balance)}
                      </td>

                      <td
                        className={`${cellPad} text-right num text-[13px] font-semibold whitespace-nowrap ${
                          row.interestDue > 0 ? "text-crimson" : "text-ink"
                        }`}
                      >
                        {formatINR(row.totalOS)}
                      </td>

                      <td className={`${cellPad} text-center whitespace-nowrap`}>
                        <select
                          aria-label={`Payment status for ${row.month}`}
                          title={
                            isManualStatus
                              ? "Manually recorded payment status"
                              : "Default payment status (Paid)"
                          }
                          value={row.status}
                          onChange={(e) => onStatusChange(actualIndex, e.target.value)}
                          className={`cursor-pointer h-7 px-2.5 rounded-md text-xs font-medium border focus:outline-none focus:ring-2 transition-colors ${
                            STATUS_STYLES[row.status] || STATUS_STYLES.Paid
                          }`}
                        >
                          <option value="Paid">Paid</option>
                          <option value="Pending">Pending</option>
                          <option value="Overdue">Overdue</option>
                          <option value="No Payment">No Payment</option>
                        </select>
                        <span
                          className={`print-cell-text text-xs font-semibold ${
                            isOverdue
                              ? "text-crimson"
                              : isPending
                              ? "text-amber"
                              : isNoPayment
                              ? "text-neutral-status"
                              : "text-paid"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="bg-surface-alt border-t border-line-strong text-[13px] font-semibold text-ink">
                  <td colSpan={4} className="px-4 py-3.5 text-left text-xs font-semibold text-ink-secondary">
                    Ledger totals ({filteredSchedule.length} {filteredSchedule.length === 1 ? "month" : "months"})
                  </td>
                  <td className="px-4 py-3.5 text-right num whitespace-nowrap">
                    {formatINR(statementSummary.totalEMI)}
                  </td>
                  <td className="px-4 py-3.5 text-right num whitespace-nowrap">
                    {formatINR(statementSummary.totalPrincipal)}
                  </td>
                  <td className="px-4 py-3.5 text-right num text-ink-secondary whitespace-nowrap">
                    {formatINR(statementSummary.totalInterest)}
                  </td>
                  <td
                    title="Closing unpaid interest due included in Total O/S"
                    className={`px-4 py-3.5 text-right num whitespace-nowrap ${
                      closingInterestDue > 0 ? "text-crimson" : "text-ink-muted"
                    }`}
                  >
                    {formatINR(closingInterestDue)}
                  </td>
                  <td className="px-4 py-3.5 text-right num text-ink-secondary whitespace-nowrap">
                    {formatINR(closingBalance)}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right num whitespace-nowrap ${
                      closingInterestDue > 0 ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {formatINR(closingTotalOS)}
                  </td>
                  <td className="px-4 py-3.5 text-center text-xs font-medium text-ink-muted">
                    Closing
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* On-Screen Closing Summary Bar */}
          <div className="print-hidden px-6 py-5 border-t border-line bg-surface-subtle flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-ink">
                Statement summary
              </div>
              <p className="text-xs text-ink-muted max-w-lg leading-relaxed">
                All figures rounded to the nearest rupee (INR) using monthly reducing-balance compounding.
                {closingInterestDue > 0
                  ? " Unpaid interest carries forward into subsequent installments until settled."
                  : " Zero unpaid interest arrears at statement close."}
              </p>
            </div>

            <div className="sm:text-right shrink-0">
              <div className="text-xs font-medium text-ink-muted mb-1">
                Total O/S
              </div>
              <div
                className={`num text-3xl font-semibold leading-none ${
                  closingInterestDue > 0 ? "text-crimson" : "text-ink"
                }`}
              >
                {formatINR(closingTotalOS)}
              </div>
              {closingInterestDue > 0 && (
                <div className="mt-1.5 num text-xs font-medium text-crimson">
                  Balance {formatINR(closingBalance)} + Interest due {formatINR(closingInterestDue)}
                </div>
              )}
            </div>
          </div>

          {/* Print-Only Financial Summary (exactly five engine-driven fields) */}
          <div className="print-only print-summary-block rounded border border-powder-blue bg-surface-subtle px-3 py-2 border-l-[3px] border-l-royal">
            <div className="text-[6.6pt] font-bold tracking-wider text-indigo uppercase mb-1.5">
              FINANCIAL SUMMARY
            </div>
            <div className="grid grid-cols-5 gap-2.5">
              <div className="min-w-0">
                <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                  Total EMI Amount
                </div>
                <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.totalEMI)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                  Total Principal Amount Paid
                </div>
                <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.totalPrincipal)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                  Total Interest Paid
                </div>
                <div className="num text-[8.2pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.totalInterestPaid)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                  Total Interest Due
                </div>
                <div
                  className={`num text-[8.2pt] font-bold leading-tight mt-0.5 ${
                    closingInterestDue > 0 ? "text-crimson" : "text-ink"
                  }`}
                >
                  {formatINR(closingInterestDue)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[5.9pt] text-ink-muted leading-tight break-words">
                  Total Outstanding Balance
                </div>
                <div className="num text-[8.2pt] font-bold text-indigo leading-tight mt-0.5">
                  {formatINR(closingBalance)}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
