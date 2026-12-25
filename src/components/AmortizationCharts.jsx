import { useMemo, useState } from "react";
import { formatCompactINR, formatINR, formatRate } from "../utils/loanMath";
import { BarChartIcon, TrendLineIcon } from "./Icons";

const W = 640;
const H = 220;
const PAD = { top: 18, right: 18, bottom: 30, left: 56 };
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
      maxStack,
      maxBal,
      pPct: (sumPrincipal / totalAlloc) * 100,
      iPct: (sumInterest / totalAlloc) * 100,
      dPct: (sumDue / totalAlloc) * 100,
    };
  }, [filteredSchedule]);

  const count = filteredSchedule.length;
  const labelStep = count <= 12 ? 1 : count <= 24 ? 2 : count <= 48 ? 4 : Math.ceil(count / 10);
  const shouldShowXLabel = (i) =>
    i === count - 1 ||
    (i % labelStep === 0 && count - 1 - i >= Math.ceil(labelStep * 0.65));
  const activeRow = hoverIdx !== null && filteredSchedule[hoverIdx] ? filteredSchedule[hoverIdx] : null;

  // Balance Curve paths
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
    const areaPath = `${balancePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;

    return { balancePath, osPath, areaPath, points };
  }, [filteredSchedule, count, stats.maxBal]);

  const yTicks = [0, 0.33, 0.66, 1];
  const activeMax = mode === "composition" ? stats.maxStack : stats.maxBal;

  // Tooltip horizontal anchor percent (flip side near right edge)
  const tooltipLeftPct =
    hoverIdx !== null && count > 0
      ? Math.min(82, Math.max(18, ((hoverIdx + 0.5) / count) * 100))
      : 50;

  return (
    <section className="print-hidden animate-fade-up stagger-2 rounded-xl border border-line bg-surface shadow-ledger flex flex-col h-full">
      {/* Header + Mode Switcher */}
      <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink tracking-tight leading-tight">
            Amortization Profile
          </h2>
          <p className="text-[11px] text-ink-muted">
            Live visualization across {count} active {count === 1 ? "installment" : "installments"}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-surface-alt/70 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode("composition");
              setHoverIdx(null);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "composition"
                ? "bg-surface text-ink shadow-sm border border-line/70"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <BarChartIcon className="w-3.5 h-3.5" />
            Composition
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("balance");
              setHoverIdx(null);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "balance"
                ? "bg-surface text-ink shadow-sm border border-line/70"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <TrendLineIcon className="w-3.5 h-3.5" />
            Balance Curve
          </button>
        </div>
      </div>

      {/* Interactive Chart Stage */}
      <div className="px-4 sm:px-5 pt-4 pb-3 flex-1 flex flex-col justify-between gap-4">
        {count === 0 ? (
          <div className="flex-1 min-h-[220px] rounded-lg border border-dashed border-line flex items-center justify-center text-sm text-ink-muted">
            No installments match the active filter criteria.
          </div>
        ) : (
          <div
            className="relative w-full"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
                {mode === "composition" ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-[2px] bg-accent" />
                      Principal
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-[2px] bg-brass" />
                      Interest
                    </span>
                    {(totalOverdue > 0 || stats.sumDue > 0) && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-crimson" />
                        Interest Due
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-[2.5px] rounded-full bg-accent" />
                      Principal Balance
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-[2px] rounded-full bg-crimson" />
                      Total O/S (incl. Due)
                    </span>
                  </>
                )}
              </div>
              <span className="text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                Hover month to inspect
              </span>
            </div>

            {/* SVG Canvas */}
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label={
                mode === "composition"
                  ? "Monthly Principal, Interest, and Interest Due stacked bar chart"
                  : "Balance and Total Outstanding trajectory chart"
              }
            >
              {/* Horizontal Gridlines & Y-Axis Ticks */}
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
                      className={t === 0 ? "stroke-line-strong" : "stroke-line"}
                      strokeWidth={t === 0 ? 1 : 0.75}
                      strokeDasharray={t === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={PAD.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-ink-muted num"
                      fontSize="9.5"
                    >
                      {formatCompactINR(val)}
                    </text>
                  </g>
                );
              })}

              {mode === "composition" ? (
                /* Stacked Bars */
                filteredSchedule.map((row, i) => {
                  const slotW = INNER_W / count;
                  const barW = Math.max(3, Math.min(34, slotW * 0.66));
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
                      style={{ opacity: isDimmed ? 0.4 : 1, transition: "opacity 160ms ease" }}
                    >
                      {/* Invisible hit column */}
                      <rect
                        x={PAD.left + i * slotW}
                        y={PAD.top}
                        width={slotW}
                        height={INNER_H + 6}
                        fill="transparent"
                      />
                      {isHovered && (
                        <rect
                          x={PAD.left + i * slotW}
                          y={PAD.top}
                          width={slotW}
                          height={INNER_H}
                          className="fill-surface-alt/70"
                        />
                      )}
                      {pH > 0 && (
                        <rect
                          x={x}
                          y={yP}
                          width={barW}
                          height={pH}
                          rx={barW > 10 ? 1.5 : 0}
                          className="fill-accent"
                        />
                      )}
                      {iH > 0 && (
                        <rect
                          x={x}
                          y={yI}
                          width={barW}
                          height={Math.max(1, iH - 0.5)}
                          rx={barW > 10 ? 1.5 : 0}
                          className="fill-brass"
                        />
                      )}
                      {dH > 0 && (
                        <rect
                          x={x}
                          y={yD}
                          width={barW}
                          height={Math.max(1.5, dH - 0.5)}
                          rx={barW > 10 ? 1.5 : 0}
                          className="fill-crimson"
                        />
                      )}
                      {shouldShowXLabel(i) && (
                        <text
                          x={PAD.left + i * slotW + slotW / 2}
                          y={H - 10}
                          textAnchor="middle"
                          className={isHovered ? "fill-ink font-semibold num" : "fill-ink-muted num"}
                          fontSize="9"
                        >
                          {row.month}
                        </text>
                      )}
                    </g>
                  );
                })
              ) : (
                /* Balance Curve */
                <g>
                  <path d={curveData.areaPath} className="fill-accent/15" />
                  <path
                    d={curveData.osPath}
                    fill="none"
                    className="stroke-crimson"
                    strokeWidth="1.9"
                    strokeDasharray={totalOverdue > 0 ? undefined : "4 3"}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <path
                    d={curveData.balancePath}
                    fill="none"
                    className="stroke-accent"
                    strokeWidth="2.3"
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
                            className="stroke-line-strong"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                        )}
                        {(count <= 24 || isHovered) && (
                          <>
                            <circle
                              cx={pt.x}
                              cy={pt.yBal}
                              r={isHovered ? 4.5 : 2.5}
                              className="fill-surface stroke-accent"
                              strokeWidth="2"
                            />
                            {pt.row.interestDue > 0 && (
                              <circle
                                cx={pt.x}
                                cy={pt.yOS}
                                r={isHovered ? 4.5 : 2.8}
                                className="fill-crimson stroke-surface"
                                strokeWidth="1.4"
                              />
                            )}
                          </>
                        )}
                        <rect
                          x={pt.x - hitW / 2}
                          y={PAD.top}
                          width={hitW}
                          height={INNER_H + 6}
                          fill="transparent"
                        />
                        {shouldShowXLabel(i) && (
                          <text
                            x={pt.x}
                            y={H - 10}
                            textAnchor="middle"
                            className={isHovered ? "fill-ink font-semibold num" : "fill-ink-muted num"}
                            fontSize="9"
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

            {/* Floating Inspection Tooltip */}
            {activeRow && (
              <div
                style={{ left: `${tooltipLeftPct}%` }}
                className="pointer-events-none absolute top-7 -translate-x-1/2 z-20 min-w-[205px] rounded-lg border border-line-strong bg-surface-elevated shadow-ledger-lg px-3 py-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-line">
                  <span className="num font-semibold text-ink">{activeRow.month}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-[0.08em] ${
                      activeRow.status === "Overdue"
                        ? "bg-crimson-soft text-crimson"
                        : activeRow.status === "Pending"
                        ? "bg-brass-soft text-brass"
                        : "bg-accent-soft text-accent"
                    }`}
                  >
                    {activeRow.status}
                  </span>
                </div>
                <div className="space-y-1 num">
                  {activeRow.interestRate !== undefined && (
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">ROI</span>
                      <span className={activeRow.rateChanged ? "font-semibold text-brass" : "text-ink-secondary"}>
                        {formatRate(activeRow.interestRate)}
                        {activeRow.rateChanged ? " (Reset)" : ""}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted">EMI</span>
                    <span className="font-semibold text-ink">{formatINR(activeRow.emi)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-accent">Principal</span>
                    <span className="text-ink">{formatINR(activeRow.principal)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-brass">Interest</span>
                    <span className="text-ink">{formatINR(activeRow.interest)}</span>
                  </div>
                  {activeRow.interestDue > 0 && (
                    <div className="flex justify-between gap-4">
                      <span className="text-crimson font-medium">Int. Due</span>
                      <span className="text-crimson font-semibold">{formatINR(activeRow.interestDue)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 pt-1 border-t border-line">
                    <span className="text-ink-muted">Total O/S</span>
                    <span className="font-semibold text-ink">{formatINR(activeRow.totalOS)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bottom Allocation Split Bar & Summary Metrics */}
        <div className="pt-3 border-t border-line space-y-3">
          <div className="h-2 w-full rounded-full overflow-hidden flex bg-surface-alt">
            <div
              className="h-full bg-accent transition-all duration-500"
              style={{ width: `${stats.pPct}%` }}
              title={`Principal: ${stats.pPct.toFixed(1)}%`}
            />
            <div
              className="h-full bg-brass transition-all duration-500"
              style={{ width: `${stats.iPct}%` }}
              title={`Interest: ${stats.iPct.toFixed(1)}%`}
            />
            {stats.dPct > 0 && (
              <div
                className="h-full bg-crimson transition-all duration-500"
                style={{ width: `${stats.dPct}%` }}
                title={`Interest Due: ${stats.dPct.toFixed(1)}%`}
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-ink-muted font-semibold">
                Total Principal
              </div>
              <div className="num text-sm font-semibold text-accent mt-0.5">
                {formatINR(stats.sumPrincipal)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-ink-muted font-semibold">
                Total Interest
              </div>
              <div className="num text-sm font-semibold text-brass mt-0.5">
                {formatINR(stats.sumInterest)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-ink-muted font-semibold">
                Status Mix
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 num text-[11px] font-medium">
                <span className="text-accent">{stats.paidCount}P</span>
                <span className="text-brass">{stats.pendingCount}W</span>
                <span className={stats.overdueCount > 0 ? "text-crimson font-semibold" : "text-ink-muted"}>
                  {stats.overdueCount}O
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
