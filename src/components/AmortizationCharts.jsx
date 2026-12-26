import { useMemo, useState } from "react";
import { formatCompactINR, formatINR, formatRate } from "../utils/loanMath";

const W = 820;
const H = 450;
const PAD = { top: 20, right: 20, bottom: 32, left: 60 };
const INNER_W = W - PAD.left - PAD.right;
const INNER_H = H - PAD.top - PAD.bottom;

export default function AmortizationCharts({ filteredSchedule, totalOverdue }) {
  const [mode, setMode] = useState("composition"); // "composition" | "balance"
  const [hoverIdx, setHoverIdx] = useState(null);

  const stats = useMemo(() => {
    const sumPrincipal = filteredSchedule.reduce((s, r) => s + r.principal, 0);
    const sumInterest = filteredSchedule.reduce((s, r) => s + r.interest, 0);
    const sumDue = filteredSchedule.reduce((s, r) => s + r.interestDue, 0);
    const paidCount = filteredSchedule.filter((r) => r.status === "Paid").length;
    const pendingCount = filteredSchedule.filter((r) => r.status === "Pending").length;
    const overdueCount = filteredSchedule.filter((r) => r.status === "Overdue").length;
    const noPaymentCount = filteredSchedule.filter((r) => r.status === "No Payment").length;

    const maxStack = Math.max(
      1,
      ...filteredSchedule.map((r) => r.principal + r.interest + r.interestDue)
    );
    const maxBal = Math.max(
      1,
      ...filteredSchedule.map((r) => Math.max(r.openingBalance, r.totalOS, r.balance))
    );

    const totalAlloc = Math.max(1, sumPrincipal + sumInterest + sumDue);

    return {
      sumPrincipal,
      sumInterest,
      sumDue,
      paidCount,
      pendingCount,
      overdueCount,
      noPaymentCount,
      maxStack,
      maxBal,
      pPct: (sumPrincipal / totalAlloc) * 100,
      iPct: (sumInterest / totalAlloc) * 100,
      dPct: (sumDue / totalAlloc) * 100,
    };
  }, [filteredSchedule]);

  const count = filteredSchedule.length;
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
  const activeRow =
    hoverIdx !== null && filteredSchedule[hoverIdx] ? filteredSchedule[hoverIdx] : null;

  const curveData = useMemo(() => {
    if (count === 0) return { balancePath: "", osPath: "", areaPath: "", points: [] };
    const xFor = (i) =>
      count === 1 ? PAD.left + INNER_W / 2 : PAD.left + (i / (count - 1)) * INNER_W;
    const yFor = (val) => PAD.top + INNER_H - (val / stats.maxBal) * INNER_H;

    const points = filteredSchedule.map((r, i) => ({
      x: xFor(i),
      yBal: yFor(r.balance),
      yOS: yFor(r.totalOS),
      row: r,
    }));

    const balancePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.yBal.toFixed(1)}`)
      .join(" ");
    const osPath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.yOS.toFixed(1)}`)
      .join(" ");
    const baseY = (PAD.top + INNER_H).toFixed(1);
    const areaPath =
      count === 1
        ? ""
        : `${balancePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;

    return { balancePath, osPath, areaPath, points };
  }, [filteredSchedule, count, stats.maxBal]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const activeMax = mode === "composition" ? stats.maxStack : stats.maxBal;
  const tooltipAlignRight =
    hoverIdx !== null && count > 1 && hoverIdx >= Math.floor(count * 0.55);

  return (
    <section className="print-hidden bg-surface flex flex-col h-full">
      {/* Compact Supporting Header */}
      <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="font-heading text-[14px] font-semibold text-ink leading-tight">
            Amortization profile
          </h2>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {count} active {count === 1 ? "installment" : "installments"} in current view
          </p>
        </div>

        <div className="flex items-center gap-5" role="tablist" aria-label="Chart display mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "composition"}
            onClick={() => {
              setMode("composition");
              setHoverIdx(null);
            }}
            className={`pb-1.5 border-b-2 text-xs transition-colors ${
              mode === "composition"
                ? "border-royal text-indigo font-semibold"
                : "border-transparent text-ink-muted font-medium hover:text-ink"
            }`}
          >
            Composition
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "balance"}
            onClick={() => {
              setMode("balance");
              setHoverIdx(null);
            }}
            className={`pb-1.5 border-b-2 text-xs transition-colors ${
              mode === "balance"
                ? "border-royal text-indigo font-semibold"
                : "border-transparent text-ink-muted font-medium hover:text-ink"
            }`}
          >
            Balance curve
          </button>
        </div>
      </div>

      {/* Main Plotting Area (compact supporting proportions) */}
      <div className="px-5 py-4 flex flex-col flex-1 min-h-0 gap-3">
        {count === 0 ? (
          <div className="flex-1 min-h-[220px] rounded-lg border border-dashed border-line flex items-center justify-center text-sm text-ink-muted">
            No installments match the active filter criteria.
          </div>
        ) : (
          <div
            className="relative flex-1 flex flex-col min-h-0 w-full"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
              <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary font-medium">
                {mode === "composition" ? (
                  <>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px]"
                        style={{ backgroundColor: "rgb(var(--color-sky-primary))" }}
                      />
                      Principal
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px]"
                        style={{ backgroundColor: "rgb(var(--color-deep-blue))" }}
                      />
                      Interest
                    </span>
                    {(totalOverdue > 0 || stats.sumDue > 0) && (
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-[2px]"
                          style={{ backgroundColor: "rgb(var(--color-crimson))" }}
                        />
                        Interest due
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-3.5 h-[2.5px] rounded-full"
                        style={{ backgroundColor: "rgb(var(--color-deep-blue))" }}
                      />
                      Principal balance
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-3.5 h-[2px] rounded-full"
                        style={{
                          backgroundColor:
                            totalOverdue > 0
                              ? "rgb(var(--color-crimson))"
                              : "rgb(var(--color-sky-primary))",
                        }}
                      />
                      Total O/S (incl. due)
                    </span>
                  </>
                )}
              </div>
              <span className="text-xs text-ink-muted">
                Hover to inspect installment
              </span>
            </div>

            {/* Crisp White SVG Canvas */}
            <div className="flex-1 min-h-[230px] flex items-center">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-full max-h-[340px] select-none overflow-visible block"
                role="img"
                aria-label={
                  mode === "composition"
                    ? "Monthly Principal, Interest, and Interest Due stacked bar chart"
                    : "Balance and Total Outstanding trajectory chart"
                }
              >
                <defs>
                  <linearGradient id="amortPowderArea" x1="0" y1="0" x2="0" y2="1">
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
                  const val = Math.round(activeMax * t);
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
                        x={PAD.left - 12}
                        y={y + 4}
                        textAnchor="end"
                        fill="rgb(var(--color-ink-muted))"
                        className="num"
                        fontSize="11.5"
                      >
                        {formatCompactINR(val)}
                      </text>
                    </g>
                  );
                })}

                {mode === "composition" ? (
                  filteredSchedule.map((row, i) => {
                    const slotW = INNER_W / count;
                    const maxBarW = count <= 4 ? 64 : count <= 8 ? 48 : 38;
                    const barW = Math.max(4, Math.min(maxBarW, slotW * 0.6));
                    const x = PAD.left + i * slotW + (slotW - barW) / 2;
                    const baseY = PAD.top + INNER_H;

                    const pH = (row.principal / stats.maxStack) * INNER_H;
                    const iH = (row.interest / stats.maxStack) * INNER_H;
                    const dH = (row.interestDue / stats.maxStack) * INNER_H;

                    const yP = baseY - pH;
                    const yI = yP - iH;
                    const yD = yI - dH;

                    const isHovered = hoverIdx === i;
                    const isDimmed = hoverIdx !== null && !isHovered;

                    return (
                      <g
                        key={row.id}
                        onMouseEnter={() => setHoverIdx(i)}
                        className="cursor-crosshair"
                        style={{
                          opacity: isDimmed ? 0.35 : 1,
                          transition: "opacity 140ms ease",
                        }}
                      >
                        <rect
                          x={PAD.left + i * slotW}
                          y={PAD.top}
                          width={slotW}
                          height={INNER_H + 8}
                          fill="transparent"
                        />
                        {isHovered && (
                          <rect
                            x={PAD.left + i * slotW}
                            y={PAD.top}
                            width={slotW}
                            height={INNER_H}
                            fill="rgb(var(--color-soft-blue))"
                            fillOpacity="0.45"
                          />
                        )}
                        {pH > 0 && (
                          <rect
                            x={x}
                            y={yP}
                            width={barW}
                            height={pH}
                            rx={barW > 14 ? 2 : 0}
                            fill="rgb(var(--color-sky-primary))"
                          />
                        )}
                        {iH > 0 && (
                          <rect
                            x={x}
                            y={yI}
                            width={barW}
                            height={Math.max(2, iH - 1.5)}
                            rx={barW > 14 ? 2 : 0}
                            fill="rgb(var(--color-deep-blue))"
                          />
                        )}
                        {dH > 0 && (
                          <rect
                            x={x}
                            y={yD}
                            width={barW}
                            height={Math.max(2, dH - 1.5)}
                            rx={barW > 14 ? 2 : 0}
                            fill="rgb(var(--color-crimson))"
                          />
                        )}
                        {shouldShowXLabel(i) && (
                          <text
                            x={PAD.left + i * slotW + slotW / 2}
                            y={H - 10}
                            textAnchor="middle"
                            fill={
                              isHovered
                                ? "rgb(var(--color-ink))"
                                : "rgb(var(--color-ink-muted))"
                            }
                            fontWeight={isHovered ? 600 : 500}
                            className="num"
                            fontSize="11"
                          >
                            {row.month}
                          </text>
                        )}
                      </g>
                    );
                  })
                ) : (
                  <g>
                    {curveData.areaPath && (
                      <path d={curveData.areaPath} fill="url(#amortPowderArea)" />
                    )}
                    <path
                      d={curveData.osPath}
                      fill="none"
                      stroke={
                        totalOverdue > 0
                          ? "rgb(var(--color-crimson))"
                          : "rgb(var(--color-sky-primary))"
                      }
                      strokeWidth="1.9"
                      strokeDasharray={totalOverdue > 0 ? undefined : "6 4"}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={curveData.balancePath}
                      fill="none"
                      stroke="rgb(var(--color-deep-blue))"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />

                    {curveData.points.map((pt, i) => {
                      const hitW = count === 1 ? INNER_W : INNER_W / (count - 1);
                      const isHovered = hoverIdx === i;
                      return (
                        <g
                          key={pt.row.id}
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
                          {(count <= 24 || isHovered) && (
                            <>
                              <circle
                                cx={pt.x}
                                cy={pt.yBal}
                                r={isHovered ? 5.2 : 3.2}
                                fill="rgb(var(--color-surface))"
                                stroke="rgb(var(--color-deep-blue))"
                                strokeWidth="2.2"
                              />
                              {pt.row.interestDue > 0 && (
                                <circle
                                  cx={pt.x}
                                  cy={pt.yOS}
                                  r={isHovered ? 5 : 3.2}
                                  fill="rgb(var(--color-crimson))"
                                  stroke="rgb(var(--color-surface))"
                                  strokeWidth="1.5"
                                />
                              )}
                            </>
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
                                isHovered
                                  ? "rgb(var(--color-ink))"
                                  : "rgb(var(--color-ink-muted))"
                              }
                              fontWeight={isHovered ? 600 : 500}
                              className="num"
                              fontSize="11"
                            >
                              {pt.row.month}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                )}
              </svg>
            </div>

            {/* Sophisticated Frosted Glass Tooltip */}
            {activeRow && (
              <div
                className={`pointer-events-none absolute top-10 z-20 min-w-[232px] rounded-xl glass-float px-4 py-3.5 text-xs ${
                  tooltipAlignRight ? "right-4" : "left-16"
                }`}
              >
                <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-line">
                  <span className="num font-semibold text-ink">{activeRow.month}</span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      activeRow.status === "Overdue"
                        ? "text-crimson"
                        : activeRow.status === "No Payment"
                        ? "text-neutral-status"
                        : activeRow.status === "Pending"
                        ? "text-amber"
                        : "text-paid"
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    {activeRow.status}
                  </span>
                </div>
                <div className="space-y-1.5 num">
                  {activeRow.interestRate !== undefined && (
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">Interest rate</span>
                      <span className="text-ink font-medium">
                        {formatRate(activeRow.interestRate)}
                        {activeRow.rateChanged ? " · reset" : ""}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted">EMI</span>
                    <span className="font-semibold text-ink">{formatINR(activeRow.emi)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted">Principal</span>
                    <span className="text-ink font-medium">{formatINR(activeRow.principal)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted">Interest</span>
                    <span className="text-ink font-medium">{formatINR(activeRow.interest)}</span>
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
                    <span className="font-medium text-ink">{formatINR(activeRow.balance)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink font-medium">Total O/S</span>
                    <span className="font-semibold text-ink">{formatINR(activeRow.totalOS)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Supporting Summary Footer */}
      <div className="px-5 py-4 border-t border-line bg-surface-subtle shrink-0 space-y-3">
        <div className="h-[4px] w-full rounded-full overflow-hidden flex bg-soft-blue">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${stats.pPct}%`,
              backgroundColor: "rgb(var(--color-sky-primary))",
            }}
            title={`Principal: ${stats.pPct.toFixed(1)}%`}
          />
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${stats.iPct}%`,
              backgroundColor: "rgb(var(--color-deep-blue))",
            }}
            title={`Interest: ${stats.iPct.toFixed(1)}%`}
          />
          {stats.dPct > 0 && (
            <div
              className="h-full transition-all duration-500"
              style={{
                width: `${stats.dPct}%`,
                backgroundColor: "rgb(var(--color-crimson))",
              }}
              title={`Interest due: ${stats.dPct.toFixed(1)}%`}
            />
          )}
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <div className="text-[11px] font-medium text-ink-muted">
              Total principal
            </div>
            <div className="num text-[15px] font-semibold text-ink mt-0.5">
              {formatINR(stats.sumPrincipal)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-ink-muted">
              Total interest
            </div>
            <div className="num text-[15px] font-semibold text-ink mt-0.5">
              {formatINR(stats.sumInterest)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-ink-muted">
              Status mix
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 num text-xs font-medium">
              <span className="text-paid">{stats.paidCount} paid</span>
              {stats.pendingCount > 0 && (
                <span className="text-amber">{stats.pendingCount} pending</span>
              )}
              {stats.overdueCount > 0 && (
                <span className="text-crimson font-semibold">{stats.overdueCount} overdue</span>
              )}
              {stats.noPaymentCount > 0 && (
                <span className="text-neutral-status font-semibold">{stats.noPaymentCount} no payment</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
