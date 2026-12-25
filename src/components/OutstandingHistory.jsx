import { useMemo, useRef, useState } from "react";
import {
  computeStatementSummary,
  formatCompactINR,
  formatINR,
  formatRate,
} from "../utils/loanMath";
import { CalendarIcon } from "./Icons";

const W = 860;
const H = 260;
const PAD = { top: 20, right: 24, bottom: 32, left: 62 };
const INNER_W = W - PAD.left - PAD.right;
const INNER_H = H - PAD.top - PAD.bottom;

const STATUS_BADGE = {
  Paid: "bg-paid-soft text-paid border-paid-line focus:border-paid focus:ring-paid/20",
  Pending: "bg-amber-soft text-amber border-amber-line focus:border-amber focus:ring-amber/20",
  Overdue: "bg-crimson-soft text-crimson border-crimson-line focus:border-crimson focus:ring-crimson/20",
  "No Payment": "bg-neutral-status-soft text-neutral-status border-neutral-status-line focus:border-neutral-status focus:ring-neutral-status/20",
  Closed: "bg-neutral-status-soft text-neutral-status border-neutral-status-line",
};

export default function OutstandingHistory({
  history,
  onRecordPayment,
  manualStatuses = {},
  statementRef,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const currentRowRef = useRef(null);

  const {
    rows,
    startLabel,
    currentLabel,
    currentMonthRow,
    isFutureLoan,
  } = history;

  const statementSummary = useMemo(
    () => computeStatementSummary(rows),
    [rows]
  );

  const summary = useMemo(() => {
    const paidMonths = statementSummary.paidCount;
    const pendingOrUnpaidMonths =
      statementSummary.pendingCount +
      statementSummary.overdueCount +
      statementSummary.noPaymentCount;
    const totalPrincipalPaid = statementSummary.totalPrincipal;
    const maxVal = Math.max(
      1,
      ...rows.map((r) => Math.max(r.openingBalance, r.closingBalance, r.totalOS))
    );
    return { paidMonths, pendingOrUnpaidMonths, totalPrincipalPaid, maxVal };
  }, [rows, statementSummary]);

  const count = rows.length;
  const labelStep =
    count <= 12
      ? 1
      : count <= 24
      ? 2
      : count <= 48
      ? 4
      : Math.ceil(count / 10);
  const shouldShowXLabel = (i) =>
    i === count - 1 ||
    (i % labelStep === 0 && count - 1 - i >= Math.ceil(labelStep * 0.65));

  const chartData = useMemo(() => {
    if (count === 0) return { linePath: "", areaPath: "", points: [] };
    const xFor = (i) =>
      count === 1 ? PAD.left + INNER_W / 2 : PAD.left + (i / (count - 1)) * INNER_W;
    const yFor = (val) =>
      PAD.top + INNER_H - (val / summary.maxVal) * INNER_H;

    const points = rows.map((row, i) => ({
      x: xFor(i),
      y: yFor(row.closingBalance),
      row,
    }));

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const baseY = (PAD.top + INNER_H).toFixed(1);
    const areaPath =
      count === 1
        ? ""
        : `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;

    return { linePath, areaPath, points };
  }, [rows, count, summary.maxVal]);

  const activeRow =
    hoverIdx !== null && rows[hoverIdx] ? rows[hoverIdx] : null;
  const tooltipAlignRight =
    hoverIdx !== null && count > 1 && hoverIdx >= Math.floor(count * 0.55);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  const handleJumpToCurrent = () => {
    if (currentRowRef.current) {
      currentRowRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  };

  return (
    <section className="animate-fade-up print-table-wrap sheet rounded-xl overflow-hidden">
      {/* Header */}
      <div className="print-hidden px-6 py-5 border-b border-line flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-[16px] font-semibold text-ink flex items-center gap-2.5 flex-wrap">
            <span>Outstanding statement</span>
            {count > 0 && (
              <span className="num text-xs font-normal text-ink-muted">
                {count} {count === 1 ? "month" : "months"}
              </span>
            )}
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            {startLabel
              ? `Month-wise outstanding tracking from EMI start date (${startLabel}) through ${currentLabel}`
              : `Tracked automatically from EMI start date through ${currentLabel}`}
          </p>
        </div>

        {currentMonthRow && (
          <button
            type="button"
            onClick={handleJumpToCurrent}
            className="print-hidden h-9 inline-flex items-center gap-2 px-3.5 rounded-lg border border-line bg-surface hover:bg-soft-blue/70 text-xs font-medium text-ink transition-colors"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-ink-muted" />
            Jump to {currentLabel}
          </button>
        )}
      </div>

      {/* Empty States */}
      {isFutureLoan ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-ink mb-1">
            EMI start date ({startLabel}) is after the current month ({currentLabel})
          </p>
          <p className="text-xs text-ink-muted">
            Month-wise outstanding records will appear once the repayment period begins.
          </p>
        </div>
      ) : count === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-ink mb-1">
            No outstanding history available yet
          </p>
          <p className="text-xs text-ink-muted">
            Generate an EMI schedule above to view month-wise balances through {currentLabel}.
          </p>
        </div>
      ) : (
        <>
          {/* Editorial Current Month Strip */}
          {currentMonthRow && (
            <div className="print-hidden px-6 py-5 border-b border-line bg-soft-blue/35 border-l-4 border-l-sky-primary">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <span className="w-1.5 h-1.5 rounded-full bg-deep-blue" />
                    Current month
                  </span>
                  <span className="num text-sm font-semibold text-ink">
                    {currentMonthRow.monthLabel}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                      STATUS_BADGE[currentMonthRow.status] || STATUS_BADGE.Closed
                    }`}
                  >
                    {currentMonthRow.status}
                  </span>
                </div>
                <div className="num text-xs text-ink-muted flex flex-wrap items-center gap-4">
                  <span className="text-paid font-medium">{summary.paidMonths} paid</span>
                  {summary.pendingOrUnpaidMonths > 0 && (
                    <span className="text-ink-secondary font-medium">
                      {summary.pendingOrUnpaidMonths} pending / unpaid
                    </span>
                  )}
                  <span>Principal paid: {formatINR(summary.totalPrincipalPaid)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
                <div>
                  <div className="text-xs text-ink-muted">Opening O/S</div>
                  <div className="num text-sm font-semibold text-ink mt-1">
                    {formatINR(currentMonthRow.openingBalance)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Interest rate</div>
                  <div className="num text-sm font-semibold text-ink mt-1">
                    {formatRate(currentMonthRow.interestRate)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">EMI amount</div>
                  <div className="num text-sm font-semibold text-ink mt-1">
                    {formatINR(currentMonthRow.emi)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Principal paid</div>
                  <div className="num text-sm font-semibold text-ink mt-1">
                    {formatINR(currentMonthRow.actualPrincipalPaid)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Interest</div>
                  <div className="num text-sm font-semibold text-ink-secondary mt-1">
                    {formatINR(currentMonthRow.interest)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Balance</div>
                  <div className="num text-sm font-semibold text-ink mt-1">
                    {formatINR(currentMonthRow.closingBalance)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Total O/S</div>
                  <div
                    className={`num text-base font-semibold mt-0.5 ${
                      currentMonthRow.interestDue > 0 ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {formatINR(currentMonthRow.totalOS)}
                  </div>
                  {currentMonthRow.interestDue > 0 && (
                    <div className="num text-[11px] text-crimson mt-0.5">
                      +{formatINR(currentMonthRow.interestDue)} int. due
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Outstanding Balance Line Chart (Crisp White Surface) */}
          <div className="print-hidden px-6 py-5 border-b border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary font-medium">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-3.5 h-[2.5px] rounded-full"
                    style={{ backgroundColor: "rgb(var(--color-deep-blue))" }}
                  />
                  Balance (outstanding principal)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: "rgb(var(--color-sky-primary))" }}
                  />
                  Current month ({currentLabel})
                </span>
                {summary.pendingOrUnpaidMonths > 0 && (
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: "rgb(var(--color-amber))" }}
                    />
                    Pending / overdue / no payment
                  </span>
                )}
              </div>
              <span className="text-xs text-ink-muted">Hover to inspect</span>
            </div>

            <div className="relative w-full" onMouseLeave={() => setHoverIdx(null)}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto max-h-[300px] select-none overflow-visible block"
                role="img"
                aria-label="Outstanding balance line chart from EMI start date through current month"
              >
                <defs>
                  <linearGradient id="outstandingPowderArea" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      style={{
                        stopColor: "rgb(var(--color-powder-blue))",
                        stopOpacity: 0.45,
                      }}
                    />
                    <stop
                      offset="100%"
                      style={{
                        stopColor: "rgb(var(--color-powder-blue))",
                        stopOpacity: 0.02,
                      }}
                    />
                  </linearGradient>
                </defs>

                {yTicks.map((t) => {
                  const y = PAD.top + INNER_H - t * INNER_H;
                  const val = Math.round(summary.maxVal * t);
                  return (
                    <g key={t}>
                      <line
                        x1={PAD.left}
                        y1={y}
                        x2={W - PAD.right}
                        y2={y}
                        stroke={
                          t === 0
                            ? "rgb(var(--color-line-strong))"
                            : "rgb(var(--color-line))"
                        }
                        strokeWidth={t === 0 ? 1.1 : 0.85}
                      />
                      <text
                        x={PAD.left - 10}
                        y={y + 4}
                        textAnchor="end"
                        fill="rgb(var(--color-ink-muted))"
                        className="num"
                        fontSize="10.5"
                      >
                        {formatCompactINR(val)}
                      </text>
                    </g>
                  );
                })}

                {chartData.areaPath && (
                  <path d={chartData.areaPath} fill="url(#outstandingPowderArea)" />
                )}
                <path
                  d={chartData.linePath}
                  fill="none"
                  stroke="rgb(var(--color-deep-blue))"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {chartData.points.map((pt, i) => {
                  const hitW = count === 1 ? INNER_W : INNER_W / (count - 1);
                  const isHovered = hoverIdx === i;
                  const isNonPaid =
                    pt.row.status === "Overdue" ||
                    pt.row.status === "Pending" ||
                    pt.row.status === "No Payment";
                  const showDot =
                    count <= 30 ||
                    isHovered ||
                    pt.row.isCurrentMonth ||
                    (isNonPaid && count <= 72);

                  return (
                    <g
                      key={pt.row.ym}
                      onMouseEnter={() => setHoverIdx(i)}
                      className="cursor-crosshair"
                    >
                      {isHovered && (
                        <line
                          x1={pt.x}
                          y1={PAD.top}
                          x2={pt.x}
                          y2={PAD.top + INNER_H}
                          stroke="rgb(var(--color-line-strong))"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                      )}
                      {pt.row.isCurrentMonth && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={8.5}
                          fill="rgb(var(--color-powder-blue))"
                          fillOpacity="0.65"
                        />
                      )}
                      {showDot && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={pt.row.isCurrentMonth ? 5 : isHovered ? 4.4 : 2.8}
                          fill={
                            pt.row.isCurrentMonth
                              ? "rgb(var(--color-deep-blue))"
                              : isNonPaid
                              ? "rgb(var(--color-crimson))"
                              : "rgb(var(--color-surface))"
                          }
                          stroke={
                            pt.row.isCurrentMonth || isNonPaid
                              ? "rgb(var(--color-surface))"
                              : "rgb(var(--color-deep-blue))"
                          }
                          strokeWidth="2"
                        />
                      )}
                      <rect
                        x={pt.x - hitW / 2}
                        y={PAD.top}
                        width={hitW}
                        height={INNER_H + 8}
                        fill="transparent"
                      />
                      {shouldShowXLabel(i) && (
                        <text
                          x={pt.x}
                          y={H - 10}
                          textAnchor="middle"
                          fill={
                            pt.row.isCurrentMonth || isHovered
                              ? "rgb(var(--color-ink))"
                              : "rgb(var(--color-ink-muted))"
                          }
                          fontWeight={pt.row.isCurrentMonth || isHovered ? 600 : 500}
                          className="num"
                          fontSize="10.5"
                        >
                          {pt.row.shortLabel}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {activeRow && (
                <div
                  className={`pointer-events-none absolute top-4 z-20 min-w-[232px] rounded-xl glass-float px-4 py-3.5 text-xs ${
                    tooltipAlignRight ? "right-4" : "left-16"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-line">
                    <span className="num font-semibold text-ink">
                      {activeRow.monthLabel}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        activeRow.isCurrentMonth
                          ? "text-ink"
                          : activeRow.status === "Overdue"
                          ? "text-crimson"
                          : activeRow.status === "Pending"
                          ? "text-amber"
                          : activeRow.status === "Paid"
                          ? "text-paid"
                          : "text-neutral-status"
                      }`}
                    >
                      {activeRow.isCurrentMonth ? "Current" : activeRow.status}
                    </span>
                  </div>
                  <div className="space-y-1.5 num">
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Opening O/S</span>
                      <span className="text-ink">{formatINR(activeRow.openingBalance)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Interest rate</span>
                      <span className="text-ink font-medium">
                        {formatRate(activeRow.interestRate)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">EMI amount</span>
                      <span className="text-ink">{formatINR(activeRow.emi)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Principal paid</span>
                      <span className="text-ink font-medium">
                        {formatINR(activeRow.actualPrincipalPaid)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Interest</span>
                      <span className="text-ink">{formatINR(activeRow.interest)}</span>
                    </div>
                    {activeRow.interestDue > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-crimson font-medium">Interest due</span>
                        <span className="text-crimson font-semibold">
                          {formatINR(activeRow.interestDue)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 pt-2 border-t border-line">
                      <span className="text-ink-muted">Balance</span>
                      <span className="text-ink font-medium">
                        {formatINR(activeRow.closingBalance)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink font-medium">Total O/S</span>
                      <span className="text-ink font-semibold">
                        {formatINR(activeRow.totalOS)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Crisp White Month-wise Table */}
          <div className="print-scroll-reset overflow-x-auto max-h-[520px] overflow-y-auto ledger-scroll">
            <table className="print-table min-w-[1020px] w-full border-collapse text-left">
              <thead>
                <tr className="bg-surface-alt border-b border-line text-[11px] font-semibold text-ink-muted">
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-left whitespace-nowrap">
                    Month &amp; year
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Opening O/S
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Applicable ROI
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    EMI amount
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Principal paid
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Interest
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
                {rows.map((row) => {
                  const isNoPayment = row.status === "No Payment";
                  const isOverdue = row.status === "Overdue";
                  const isPending = row.status === "Pending";
                  const isEditable =
                    row.source === "schedule" && typeof onRecordPayment === "function";
                  const isManualStatus = Object.prototype.hasOwnProperty.call(
                    manualStatuses,
                    row.ym
                  );

                  return (
                    <tr
                      key={row.ym}
                      ref={row.isCurrentMonth ? currentRowRef : null}
                      className={`transition-colors ${
                        row.isCurrentMonth
                          ? "bg-soft-blue/55 hover:bg-soft-blue/80"
                          : isOverdue
                          ? "bg-crimson-soft/35 hover:bg-crimson-soft/50"
                          : isPending
                          ? "bg-amber-soft/35 hover:bg-amber-soft/50"
                          : isNoPayment
                          ? "bg-neutral-status-soft/60 hover:bg-soft-blue/45"
                          : "bg-surface hover:bg-soft-blue/45"
                      }`}
                    >
                      <td
                        className={`px-4 py-3.5 whitespace-nowrap border-l-2 ${
                          row.isCurrentMonth
                            ? "border-l-sky-primary"
                            : isOverdue
                            ? "border-l-crimson"
                            : isPending
                            ? "border-l-amber"
                            : isNoPayment
                            ? "border-l-neutral-status-line"
                            : "border-l-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="num text-[13px] font-medium text-ink">
                            {row.monthLabel}
                          </span>
                          {row.isCurrentMonth && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-powder-blue text-ink text-[10px] font-semibold">
                              Current
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right num text-[13px] text-ink-secondary whitespace-nowrap">
                        {formatINR(row.openingBalance)}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <span
                          className={`num text-[13px] ${
                            row.rateChanged
                              ? "text-ink font-semibold"
                              : "text-ink-secondary"
                          }`}
                        >
                          {formatRate(row.interestRate)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right num text-[13px] text-ink whitespace-nowrap">
                        {row.emi > 0 ? formatINR(row.emi) : "—"}
                      </td>

                      <td className="px-4 py-3.5 text-right num text-[13px] font-medium whitespace-nowrap">
                        {row.actualPrincipalPaid > 0 ? (
                          <span className="text-ink">
                            {formatINR(row.actualPrincipalPaid)}
                          </span>
                        ) : (
                          <span className="text-ink-muted">₹0</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right num text-[13px] text-ink-secondary whitespace-nowrap">
                        {row.interest > 0 ? formatINR(row.interest) : "—"}
                      </td>

                      <td className="px-4 py-3.5 text-right num text-[13px] font-medium text-ink whitespace-nowrap">
                        {formatINR(row.closingBalance)}
                      </td>

                      <td
                        title={
                          row.interestDue > 0
                            ? `Balance ${formatINR(row.closingBalance)} + Interest due ${formatINR(row.interestDue)}`
                            : `Balance ${formatINR(row.closingBalance)} (no unpaid interest)`
                        }
                        className={`px-4 py-3.5 text-right num text-[13px] font-semibold whitespace-nowrap ${
                          row.interestDue > 0 ? "text-crimson" : "text-ink"
                        }`}
                      >
                        {formatINR(row.totalOS)}
                      </td>

                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        {isEditable ? (
                          <>
                            <select
                              aria-label={`Payment status for ${row.monthLabel}`}
                              title={
                                isManualStatus
                                  ? "Manually recorded payment status"
                                  : "Default payment status (Paid)"
                              }
                              value={row.status}
                              onChange={(e) => onRecordPayment(row.ym, e.target.value)}
                              className={`cursor-pointer h-7 px-2.5 rounded-md border text-xs font-medium focus:outline-none focus:ring-2 transition-colors ${
                                STATUS_BADGE[row.status] || STATUS_BADGE.Paid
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
                          </>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${
                              STATUS_BADGE[row.status] || STATUS_BADGE.Closed
                            }`}
                          >
                            {row.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-surface-alt border-t border-line-strong text-[13px] font-semibold text-ink">
                  <td colSpan={3} className="px-4 py-3.5 text-left text-xs font-semibold text-ink-secondary">
                    Statement totals ({count} {count === 1 ? "month" : "months"})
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
                  <td className="px-4 py-3.5 text-right num text-ink-secondary whitespace-nowrap">
                    {formatINR(statementSummary.closingBalance)}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right num whitespace-nowrap ${
                      statementSummary.closingInterestDue > 0 ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {formatINR(statementSummary.closingTotalOS)}
                  </td>
                  <td className="px-4 py-3.5 text-center text-xs font-medium text-ink-muted">
                    Closing
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="print-hidden px-6 py-4 border-t border-line bg-surface-subtle text-xs text-ink-muted leading-relaxed">
            Starts strictly from the EMI start date through {currentLabel} using the same underlying amortization schedule.{" "}
            <span className="font-medium text-ink">Total O/S = Balance + Interest due.</span>{" "}
            Manual status edits stay synchronized across both views and are preserved.
          </div>

          {/* Print-Only Compact Financial Summary Block (keeps short statements on 1 A4 page) */}
          <div className="print-only print-summary-block rounded border border-powder-blue bg-surface-subtle px-3 py-2 border-l-[3px] border-l-sky-primary">
            <div className="text-[6.8pt] font-bold tracking-wide text-ink uppercase mb-1.5">
              Financial Summary
            </div>
            <div className="grid grid-cols-5 gap-3 pb-1.5 border-b border-line">
              <div>
                <div className="text-[6.2pt] text-ink-muted leading-tight">Total principal paid</div>
                <div className="num text-[8.6pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.totalPrincipal)}
                </div>
              </div>
              <div>
                <div className="text-[6.2pt] text-ink-muted leading-tight">Total interest</div>
                <div className="num text-[8.6pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.totalInterest)}
                </div>
              </div>
              <div>
                <div className="text-[6.2pt] text-ink-muted leading-tight">Outstanding principal</div>
                <div className="num text-[8.6pt] font-bold text-ink leading-tight mt-0.5">
                  {formatINR(statementSummary.closingBalance)}
                </div>
              </div>
              <div>
                <div className="text-[6.2pt] text-ink-muted leading-tight">Outstanding interest</div>
                <div
                  className={`num text-[8.6pt] font-bold leading-tight mt-0.5 ${
                    statementSummary.closingInterestDue > 0 ? "text-crimson" : "text-ink"
                  }`}
                >
                  {formatINR(statementSummary.closingInterestDue)}
                </div>
              </div>
              <div>
                <div className="text-[6.2pt] text-ink-muted leading-tight">Total O/S</div>
                <div
                  className={`num text-[9pt] font-bold leading-tight mt-0.5 ${
                    statementSummary.closingInterestDue > 0 ? "text-crimson" : "text-ink"
                  }`}
                >
                  {formatINR(statementSummary.closingTotalOS)}
                </div>
              </div>
            </div>
            <div className="pt-1.5 flex items-center justify-between text-[6.8pt] text-ink-secondary">
              <span className="num">
                Payment status breakdown: &nbsp;
                Paid: {statementSummary.paidCount} &nbsp;|&nbsp;
                Pending: {statementSummary.pendingCount} &nbsp;|&nbsp;
                Overdue: {statementSummary.overdueCount} &nbsp;|&nbsp;
                No Payment: {statementSummary.noPaymentCount}
                {statementSummary.closedCount > 0 && ` | Closed: ${statementSummary.closedCount}`}
              </span>
              <span className="text-ink-muted">
                Meridian Ledger{statementRef ? ` · Ref ${statementRef}` : ""} · All amounts in INR
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
