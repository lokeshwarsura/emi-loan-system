import { useMemo, useRef, useState } from "react";
import { formatCompactINR, formatINR, formatRate } from "../utils/loanMath";
import { CalendarIcon, TrendLineIcon } from "./Icons";

const W = 860;
const H = 250;
const PAD = { top: 20, right: 24, bottom: 34, left: 64 };
const INNER_W = W - PAD.left - PAD.right;
const INNER_H = H - PAD.top - PAD.bottom;

const STATUS_BADGE = {
  Paid: "bg-paid-soft text-paid border-paid-line focus:border-paid focus:ring-paid/20",
  Pending: "bg-amber-soft text-amber border-amber-line focus:border-amber focus:ring-amber/20",
  Overdue: "bg-crimson-soft text-crimson border-crimson-line focus:border-crimson focus:ring-crimson/20",
  "No Payment": "bg-neutral-status-soft text-neutral-status border-neutral-status-line focus:border-neutral-status focus:ring-neutral-status/20",
  Closed: "bg-neutral-status-soft text-neutral-status border-neutral-status-line",
};

export default function OutstandingHistory({ history, onRecordPayment, manualStatuses = {} }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const currentRowRef = useRef(null);

  const {
    rows,
    startLabel,
    currentLabel,
    currentMonthRow,
    isFutureLoan,
  } = history;

  const summary = useMemo(() => {
    const paidMonths = rows.filter((r) => r.status === "Paid").length;
    const pendingOrUnpaidMonths = rows.filter(
      (r) =>
        r.status === "Pending" ||
        r.status === "Overdue" ||
        r.status === "No Payment"
    ).length;
    const totalPrincipalPaid = rows.reduce(
      (sum, r) => sum + (Number(r.actualPrincipalPaid) || 0),
      0
    );
    const maxVal = Math.max(
      1,
      ...rows.map((r) => Math.max(r.openingBalance, r.closingBalance, r.totalOS))
    );
    return { paidMonths, pendingOrUnpaidMonths, totalPrincipalPaid, maxVal };
  }, [rows]);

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
  const tooltipAlignRight = hoverIdx !== null && count > 1 && hoverIdx >= Math.floor(count * 0.6);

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
    <section className="animate-fade-up print-table-wrap solid-card rounded-xl overflow-hidden">
      {/* Section Header */}
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface-alt/70">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-soft-blue border border-powder-blue/70 text-ink">
            <TrendLineIcon className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink leading-tight flex items-center gap-2 flex-wrap">
              <span>Outstanding Statement</span>
              {count > 0 && (
                <span className="num text-[11px] font-medium px-2 py-0.5 rounded-md bg-surface text-ink-secondary border border-line">
                  {count} {count === 1 ? "month" : "months"}
                </span>
              )}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {startLabel
                ? `Month-wise outstanding tracking from EMI Start Date (${startLabel}) through ${currentLabel}`
                : `Tracked automatically from EMI Start Date through ${currentLabel}`}
            </p>
          </div>
        </div>

        <div className="print-hidden flex items-center gap-2 flex-wrap">
          {currentMonthRow && (
            <button
              type="button"
              onClick={handleJumpToCurrent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-soft-blue text-ink-secondary text-xs font-semibold hover:bg-light-blue hover:text-ink transition-colors"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Jump to {currentLabel}
            </button>
          )}
        </div>
      </div>

      {/* Future Loan / Empty State */}
      {isFutureLoan ? (
        <div className="p-10 text-center">
          <p className="text-sm font-medium text-ink mb-1">
            EMI Start Date ({startLabel}) is after the current month ({currentLabel})
          </p>
          <p className="text-xs text-ink-muted">
            Month-wise outstanding records will appear once the EMI repayment period begins.
          </p>
        </div>
      ) : count === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm font-medium text-ink mb-1">
            No outstanding history available yet
          </p>
          <p className="text-xs text-ink-muted">
            Generate an EMI schedule above to view month-wise balances through {currentLabel}.
          </p>
        </div>
      ) : (
        <>
          {/* Dedicated CURRENT MONTH Highlight Strip */}
          {currentMonthRow && (
            <div className="px-5 py-4 border-b border-line bg-canvas/70">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-primary text-ink text-[10px] font-semibold uppercase tracking-[0.1em]">
                    <span className="w-1.5 h-1.5 rounded-full bg-ink" />
                    Current Month
                  </span>
                  <span className="num text-sm font-semibold text-ink">
                    {currentMonthRow.monthLabel}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-[0.06em] ${
                      STATUS_BADGE[currentMonthRow.status] || STATUS_BADGE.Closed
                    }`}
                  >
                    {currentMonthRow.status}
                  </span>
                </div>
                <div className="num text-[11px] text-ink-muted flex flex-wrap items-center gap-3">
                  <span className="text-paid font-medium">{summary.paidMonths} paid</span>
                  {summary.pendingOrUnpaidMonths > 0 && (
                    <span className="text-ink-secondary font-medium">
                      {summary.pendingOrUnpaidMonths} pending / unpaid
                    </span>
                  )}
                  <span>Principal Paid: {formatINR(summary.totalPrincipalPaid)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                <div className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    Opening O/S
                  </div>
                  <div className="num text-sm font-semibold text-ink mt-0.5">
                    {formatINR(currentMonthRow.openingBalance)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    Applicable ROI
                  </div>
                  <div className="num text-sm font-semibold text-deep-blue mt-0.5">
                    {formatRate(currentMonthRow.interestRate)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    EMI Amount
                  </div>
                  <div className="num text-sm font-semibold text-ink mt-0.5">
                    {formatINR(currentMonthRow.emi)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    Principal Paid
                  </div>
                  <div className="num text-sm font-semibold text-accent mt-0.5">
                    {formatINR(currentMonthRow.actualPrincipalPaid)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    Interest
                  </div>
                  <div className="num text-sm font-semibold text-deep-blue mt-0.5">
                    {formatINR(currentMonthRow.interest)}
                  </div>
                </div>
                <div className="rounded-lg border border-sky-secondary bg-surface px-3 py-2">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted font-semibold">
                    Balance
                  </div>
                  <div className="num text-sm font-bold text-ink mt-0.5">
                    {formatINR(currentMonthRow.closingBalance)}
                  </div>
                </div>
                <div
                  className={`rounded-lg border px-3 py-2 ${
                    currentMonthRow.interestDue > 0
                      ? "border-crimson/35 bg-crimson-soft/40"
                      : "border-deep-blue/30 bg-accent-soft/60"
                  }`}
                >
                  <div
                    className={`text-[10px] uppercase tracking-[0.1em] font-semibold ${
                      currentMonthRow.interestDue > 0 ? "text-crimson" : "text-deep-blue"
                    }`}
                  >
                    Total O/S
                  </div>
                  <div
                    className={`num text-sm font-bold mt-0.5 ${
                      currentMonthRow.interestDue > 0 ? "text-crimson" : "text-deep-blue"
                    }`}
                  >
                    {formatINR(currentMonthRow.totalOS)}
                  </div>
                  {currentMonthRow.interestDue > 0 && (
                    <div className="num text-[9px] text-crimson mt-0.5">
                      +{formatINR(currentMonthRow.interestDue)} int. due
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Crisp Solid White Outstanding Balance Line Chart */}
          <div className="print-hidden px-6 pt-4 pb-4 border-b border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-[2.5px] rounded-full bg-accent" />
                  Balance (Outstanding Principal)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-sky-primary/35" />
                  Current Month ({currentLabel})
                </span>
                {summary.pendingOrUnpaidMonths > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber" />
                    Pending / Overdue / No Payment
                  </span>
                )}
              </div>
              <span className="text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                Hover point to inspect
              </span>
            </div>

            <div className="relative w-full" onMouseLeave={() => setHoverIdx(null)}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto max-h-[300px] select-none overflow-visible block"
                role="img"
                aria-label="Outstanding balance line chart from EMI Start Date through current month"
              >
                <defs>
                  <linearGradient id="outstandingSkyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      style={{
                        stopColor: "rgb(var(--color-sky-primary))",
                        stopOpacity: 0.22,
                      }}
                    />
                    <stop
                      offset="100%"
                      style={{
                        stopColor: "rgb(var(--color-sky-primary))",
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
                        className={t === 0 ? "stroke-line-strong" : "stroke-line"}
                        strokeWidth={t === 0 ? 1.1 : 0.85}
                        strokeDasharray={t === 0 ? undefined : "3 3"}
                      />
                      <text
                        x={PAD.left - 10}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-ink-muted num"
                        fontSize="10.5"
                      >
                        {formatCompactINR(val)}
                      </text>
                    </g>
                  );
                })}

                {chartData.areaPath && (
                  <path d={chartData.areaPath} fill="url(#outstandingSkyAreaGrad)" />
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
                          className="stroke-line-strong"
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                      )}
                      {pt.row.isCurrentMonth && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={8.5}
                          fill="rgb(var(--color-sky-primary))"
                          fillOpacity="0.22"
                        />
                      )}
                      {showDot && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={
                            pt.row.isCurrentMonth
                              ? 5
                              : isHovered
                              ? 4.4
                              : 2.8
                          }
                          fill={
                            pt.row.isCurrentMonth
                              ? "rgb(var(--color-accent))"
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
                          y={H - 12}
                          textAnchor="middle"
                          className={
                            pt.row.isCurrentMonth
                              ? "fill-deep-blue font-semibold num"
                              : isHovered
                              ? "fill-ink font-semibold num"
                              : "fill-ink-muted num"
                          }
                          fontSize="10"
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
                  className={`pointer-events-none absolute top-4 z-20 min-w-[225px] rounded-xl glass-float px-4 py-3 text-xs ${
                    tooltipAlignRight ? "right-2" : "left-16"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-line">
                    <span className="num font-semibold text-ink">
                      {activeRow.monthLabel}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-[0.06em] ${
                        activeRow.isCurrentMonth
                          ? "bg-sky-primary text-ink border-sky-primary"
                          : STATUS_BADGE[activeRow.status] || STATUS_BADGE.Closed
                      }`}
                    >
                      {activeRow.isCurrentMonth ? "Current" : activeRow.status}
                    </span>
                  </div>
                  <div className="space-y-1 num">
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Opening O/S</span>
                      <span className="text-ink">{formatINR(activeRow.openingBalance)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">ROI</span>
                      <span className="text-deep-blue font-medium">
                        {formatRate(activeRow.interestRate)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">EMI Amount</span>
                      <span className="text-ink">{formatINR(activeRow.emi)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-accent font-medium">Principal Paid</span>
                      <span className="text-ink">{formatINR(activeRow.actualPrincipalPaid)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-deep-blue font-medium">Interest</span>
                      <span className="text-ink">{formatINR(activeRow.interest)}</span>
                    </div>
                    {activeRow.interestDue > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-crimson font-medium">Interest Due</span>
                        <span className="text-crimson font-semibold">
                          {formatINR(activeRow.interestDue)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 pt-1 border-t border-line">
                      <span className="text-ink-muted">Balance</span>
                      <span className="text-ink font-medium">{formatINR(activeRow.closingBalance)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted font-medium">Total O/S</span>
                      <span className="text-deep-blue font-semibold">
                        {formatINR(activeRow.totalOS)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Month-wise Outstanding Statement Table */}
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto ledger-scroll">
            <table className="print-table min-w-[1020px] w-full border-collapse text-left">
              <thead>
                <tr className="bg-surface-alt border-b border-line-strong text-[10px] uppercase tracking-[0.12em] font-semibold text-ink-secondary">
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-left whitespace-nowrap">
                    Month &amp; Year
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Opening O/S
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Applicable ROI
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    EMI Amount
                  </th>
                  <th className="sticky top-0 z-10 bg-surface-alt px-4 py-3 text-right whitespace-nowrap">
                    Principal Paid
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
                    Payment Status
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
                          ? "bg-soft-blue hover:bg-light-blue/70"
                          : isOverdue
                          ? "bg-crimson-soft/35 hover:bg-crimson-soft/50"
                          : isPending
                          ? "bg-amber-soft/35 hover:bg-amber-soft/50"
                          : isNoPayment
                          ? "bg-neutral-status-soft/60 hover:bg-soft-blue/70"
                          : "bg-surface hover:bg-soft-blue"
                      }`}
                    >
                      <td
                        className={`px-4 py-2.5 whitespace-nowrap border-l-2 ${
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
                        <div className="flex items-center gap-2">
                          <span className="num text-[13px] font-semibold text-ink">
                            {row.monthLabel}
                          </span>
                          {row.isCurrentMonth && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-primary text-ink text-[9px] font-semibold uppercase tracking-[0.08em]">
                              Current Month
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 text-right num text-[13px] text-ink-secondary whitespace-nowrap">
                        {formatINR(row.openingBalance)}
                      </td>

                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <span
                          className={`num text-[12px] font-medium ${
                            row.rateChanged ? "text-deep-blue font-semibold" : "text-ink-secondary"
                          }`}
                        >
                          {formatRate(row.interestRate)}
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 text-right num text-[13px] text-ink whitespace-nowrap">
                        {row.emi > 0 ? formatINR(row.emi) : "—"}
                      </td>

                      <td className="px-3.5 py-2.5 text-right num text-[13px] font-medium whitespace-nowrap">
                        {row.actualPrincipalPaid > 0 ? (
                          <span className="text-accent">
                            {formatINR(row.actualPrincipalPaid)}
                          </span>
                        ) : (
                          <span className="text-ink-muted">₹0</span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-right num text-[13px] text-deep-blue whitespace-nowrap">
                        {row.interest > 0 ? formatINR(row.interest) : "—"}
                      </td>

                      {/* Balance (Remaining Outstanding Principal) */}
                      <td className="px-3.5 py-2.5 text-right num text-[13px] font-medium text-ink whitespace-nowrap">
                        {formatINR(row.closingBalance)}
                      </td>

                      {/* Total O/S = Balance + Outstanding Interest Due */}
                      <td
                        title={
                          row.interestDue > 0
                            ? `Balance ${formatINR(row.closingBalance)} + Interest Due ${formatINR(row.interestDue)}`
                            : `Balance ${formatINR(row.closingBalance)} (no unpaid interest)`
                        }
                        className={`px-3.5 py-2.5 text-right num text-[13px] font-semibold whitespace-nowrap ${
                          row.interestDue > 0
                            ? "text-crimson"
                            : row.isCurrentMonth
                            ? "text-deep-blue"
                            : "text-deep-blue"
                        }`}
                      >
                        {formatINR(row.totalOS)}
                      </td>

                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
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
                              className={`cursor-pointer px-2.5 py-1 rounded-full border text-[10px] font-semibold tracking-[0.03em] focus:outline-none focus:ring-2 transition-colors ${
                                STATUS_BADGE[row.status] || STATUS_BADGE.Paid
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
                          </>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[10px] font-semibold tracking-[0.04em] ${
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
            </table>
          </div>

          {/* Transparent Tracking Note */}
          <div className="px-5 py-3 border-t border-line bg-surface-alt/35 text-[11px] text-ink-muted leading-relaxed">
            Starts strictly from the <span className="font-semibold text-ink">EMI Start Date</span> through{" "}
            <span className="font-semibold text-ink">{currentLabel}</span> using the same underlying amortization
            schedule. <span className="font-semibold text-deep-blue">Total O/S = Balance + Interest Due</span>.
            Newly generated EMI rows default to <span className="font-semibold text-deep-blue">Paid</span>; manual
            status edits sync automatically across both views and are preserved.
          </div>
        </>
      )}
    </section>
  );
}
