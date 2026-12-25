import { useMemo, useState } from "react";
import { formatINR, formatRate } from "../utils/loanMath";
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
  totalOverdue,
  lastBalance,
  policy,
  manualStatuses = {},
  onUpdateEMI,
  onStatusChange,
  onResetFilters,
  onGenerate,
}) {
  const [compact, setCompact] = useState(false);

  const totals = useMemo(() => {
    return filteredSchedule.reduce(
      (acc, row) => {
        acc.emi += Number(row.emi) || 0;
        acc.principal += Number(row.principal) || 0;
        acc.interest += Number(row.interest) || 0;
        return acc;
      },
      { emi: 0, principal: 0, interest: 0 }
    );
  }, [filteredSchedule]);

  const cellPad = compact ? "px-3 py-2" : "px-3.5 sm:px-4 py-3";
  const lastRow =
    filteredSchedule.length > 0
      ? filteredSchedule[filteredSchedule.length - 1]
      : null;

  return (
    <section className="animate-fade-up stagger-4 print-table-wrap solid-card rounded-xl overflow-hidden">
      {/* Table Header Bar */}
      <div className="print-hidden px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink flex items-center gap-2">
            <span>Amortization Ledger</span>
            <span className="num text-[11px] font-medium px-2 py-0.5 rounded-md bg-surface-alt text-ink-secondary border border-line">
              {filteredSchedule.length} {filteredSchedule.length === 1 ? "row" : "rows"}
            </span>
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Edit any EMI cell or payment status inline — subsequent balances and carry-forward interest recalculate automatically.
          </p>
        </div>

        {/* Density Toggle */}
        <div className="inline-flex rounded-lg border border-line bg-surface-alt p-1 gap-1">
          <button
            type="button"
            onClick={() => setCompact(false)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              !compact
                ? "bg-surface text-ink shadow-sm border border-line/70"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Comfortable
          </button>
          <button
            type="button"
            onClick={() => setCompact(true)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              compact
                ? "bg-surface text-ink shadow-sm border border-line/70"
                : "text-ink-muted hover:text-ink"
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
            className="inline-flex items-center px-4 py-2 rounded-lg bg-sky-primary hover:bg-sky-hover text-ink text-xs font-semibold transition-colors"
          >
            Generate EMI Schedule
          </button>
        </div>
      ) : filteredSchedule.length === 0 ? (
        <div className="p-12 text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-brass-soft text-brass mb-3">
            <AlertDotIcon className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-ink mb-1">No installments match your active filters</p>
          <p className="text-xs text-ink-muted mb-5">
            Try widening your start/end month range or clearing custom month entries.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-line-strong bg-surface hover:bg-surface-alt text-xs font-semibold text-ink transition-colors"
          >
            <RotateCcwIcon className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          {/* Responsive Table Scroll Area */}
          <div className="overflow-x-auto max-h-[640px] overflow-y-auto ledger-scroll">
            <table className="print-table min-w-[1060px] w-full border-collapse text-left">
              <thead>
                <tr className="bg-surface-alt border-b border-line-strong text-[10px] uppercase tracking-[0.13em] font-semibold text-ink-secondary">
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
                    Opening Balance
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
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Interest Due
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Balance
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Total O/S
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-center whitespace-nowrap w-40">
                    Payment Status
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
                          ? "bg-neutral-status-soft/60 hover:bg-soft-blue/70"
                          : "bg-surface hover:bg-soft-blue"
                      }`}
                    >
                      {/* Sl. No */}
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

                      {/* Month */}
                      <td className={`${cellPad} whitespace-nowrap`}>
                        <div className="flex items-center gap-2">
                          <span className="num text-[13px] font-semibold text-ink">
                            {row.month}
                          </span>
                          {isModifiedEMI && (
                            <span
                              title={`Custom EMI (Scheduled: ${formatINR(baselineEMI)})`}
                              className="print-hidden w-1.5 h-1.5 rounded-full bg-brass shrink-0"
                            />
                          )}
                        </div>
                      </td>

                      {/* Applicable Periodic ROI */}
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
                            className={`num text-[12px] font-medium ${
                              policy?.isPenal
                                ? "text-crimson font-semibold"
                                : row.rateChanged
                                ? "text-brass font-semibold"
                                : "text-ink-secondary"
                            }`}
                          >
                            {row.interestRate !== undefined
                              ? formatRate(row.interestRate)
                              : "—"}
                          </span>
                          {policy?.isPenal ? (
                            <span className="print-hidden text-[9px] uppercase tracking-[0.08em] font-semibold text-crimson leading-none mt-0.5">
                              Penal
                            </span>
                          ) : row.rateChanged ? (
                            <span className="print-hidden text-[9px] uppercase tracking-[0.08em] font-semibold text-brass leading-none mt-0.5">
                              Reset
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Opening Balance */}
                      <td className={`${cellPad} text-right num text-[13px] text-ink-secondary whitespace-nowrap`}>
                        {formatINR(row.openingBalance)}
                      </td>

                      {/* Editable EMI */}
                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isModifiedEMI && (
                            <button
                              type="button"
                              onClick={() => onUpdateEMI(actualIndex, baselineEMI)}
                              title={`Restore scheduled EMI (${formatINR(baselineEMI)})`}
                              className="print-hidden opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-ink-muted hover:text-accent hover:bg-accent-soft transition-all"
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
                              className={`num no-spinner w-[86px] pl-4 pr-2 py-1 text-right text-[13px] font-medium rounded-md border transition-all focus:outline-none focus:ring-2 ${
                                isModifiedEMI
                                  ? "border-sky-primary bg-light-blue/70 text-ink focus:border-accent focus:ring-sky-primary/25"
                                  : "border-line bg-surface/75 hover:border-line-strong hover:bg-surface text-ink focus:border-sky-primary focus:bg-surface focus:ring-sky-primary/25"
                              }`}
                            />
                          </div>
                          <span className="print-cell-text num text-[13px] font-medium text-ink">
                            {formatINR(row.emi)}
                          </span>
                        </div>
                      </td>

                      {/* Principal */}
                      <td className={`${cellPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex flex-col items-end">
                          <span className="num text-[13px] font-medium text-accent">
                            {formatINR(row.principal)}
                          </span>
                          <span className="print-hidden mt-1 h-[2px] w-14 rounded-full bg-surface-alt overflow-hidden">
                            <span
                              className="block h-full bg-sky-primary rounded-full transition-all duration-300"
                              style={{ width: `${principalShare}%` }}
                            />
                          </span>
                        </div>
                      </td>

                      {/* Interest */}
                      <td className={`${cellPad} text-right num text-[13px] text-deep-blue whitespace-nowrap`}>
                        {formatINR(row.interest)}
                      </td>

                      {/* Interest Due */}
                      <td className={`${cellPad} text-right num text-[13px] whitespace-nowrap`}>
                        {row.interestDue > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-crimson-soft text-crimson font-semibold">
                            {formatINR(row.interestDue)}
                          </span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>

                      {/* Balance */}
                      <td className={`${cellPad} text-right num text-[13px] text-ink-secondary whitespace-nowrap`}>
                        {formatINR(row.balance)}
                      </td>

                      {/* Total O/S */}
                      <td className={`${cellPad} text-right num text-[13px] font-semibold whitespace-nowrap ${
                        row.interestDue > 0 ? "text-crimson" : "text-ink"
                      }`}>
                        {formatINR(row.totalOS)}
                      </td>

                      {/* Editable Payment Status */}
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
                          className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-[0.03em] border focus:outline-none focus:ring-2 transition-colors ${
                            STATUS_STYLES[row.status] || STATUS_STYLES.Paid
                          }`}
                        >
                          <option value="Paid">Paid</option>
                          <option value="Pending">Pending</option>
                          <option value="Overdue">Overdue</option>
                          <option value="No Payment">No Payment</option>
                        </select>
                        <span
                          className={`print-cell-text text-[11px] font-semibold ${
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

              {/* Totals Footer Row */}
              <tfoot>
                <tr className="bg-surface-alt border-t-2 border-line-strong text-[12px] font-semibold text-ink">
                  <td colSpan={4} className="px-4 py-3 text-left uppercase tracking-[0.12em] text-[10px] text-ink-secondary">
                    Ledger Totals ({filteredSchedule.length} {filteredSchedule.length === 1 ? "Month" : "Months"})
                  </td>
                  <td className="px-4 py-3 text-right num whitespace-nowrap">
                    {formatINR(totals.emi)}
                  </td>
                  <td className="px-4 py-3 text-right num text-accent whitespace-nowrap">
                    {formatINR(totals.principal)}
                  </td>
                  <td className="px-4 py-3 text-right num text-brass whitespace-nowrap">
                    {formatINR(totals.interest)}
                  </td>
                  <td className={`px-4 py-3 text-right num whitespace-nowrap ${
                    totalOverdue > 0 ? "text-crimson" : "text-ink-muted"
                  }`}>
                    {totalOverdue > 0 ? formatINR(totalOverdue) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right num text-ink-secondary whitespace-nowrap">
                    {formatINR(lastRow ? lastRow.balance : 0)}
                  </td>
                  <td className={`px-4 py-3 text-right num whitespace-nowrap ${
                    totalOverdue > 0 ? "text-crimson" : "text-deep-blue"
                  }`}>
                    {formatINR(lastBalance)}
                  </td>
                  <td className="px-4 py-3 text-center text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                    Closing
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Closing Balance Statement Footer */}
          <div className="px-5 sm:px-6 py-5 border-t border-line bg-surface-alt/40 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-[0.14em] font-semibold text-ink-muted">
                Statement Summary
              </div>
              <p className="text-xs text-ink-secondary max-w-md leading-relaxed">
                All figures rounded to the nearest rupee (INR) using monthly reducing-balance compounding.
                {totalOverdue > 0
                  ? " Unpaid interest carries forward into subsequent installments until settled."
                  : " Account has zero cumulative interest arrears in the current view."}
              </p>
            </div>

            <div className="sm:text-right shrink-0">
              <div className="text-[10px] uppercase tracking-[0.14em] font-semibold text-ink-muted mb-1">
                Total O/S
              </div>
              <div
                className={`num text-3xl font-semibold leading-tight ${
                  totalOverdue > 0 ? "text-crimson" : "text-ink"
                }`}
              >
                {formatINR(lastBalance)}
              </div>
              {totalOverdue > 0 && (
                <div className="mt-1.5 num text-xs font-medium text-crimson">
                  Balance {formatINR(lastRow ? lastRow.balance : 0)} + Interest Due {formatINR(totalOverdue)}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
