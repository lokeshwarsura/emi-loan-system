import { useMemo, useState } from "react";
import { formatCompactINR, formatINR, formatRate } from "../utils/loanMath";
import { BarChartIcon, TrendLineIcon } from "./Icons";

const W = 800;
const H = 460;
const PAD = { top: 20, right: 20, bottom: 32, left: 58 };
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
    const areaPath =
      count === 1
        ? ""
        : `${balancePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;

    return { balancePath, osPath, areaPath, points };
  }, [filteredSchedule, count, stats.maxBal]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const activeMax = mode === "composition" ? stats.maxStack : stats.maxBal;

  // Keep tooltip comfortably inside plot boundaries without clipping
  const tooltipAlignRight =
    hoverIdx !== null && count > 1 && hoverIdx >= Math.floor(count * 0.55);

  return (
    <section className="print-hidden animate-fade-up stagger-2 solid-card rounded-xl flex flex-col h-full">
      {/* Header + Mode Switcher */}
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-ink leading-tight">
            Amortization Profile
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Live visualization across {count} active {count === 1 ? "installment" : "installments"}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-surface-alt p-1 gap-1">
          <button
            type="button"
            onClick={() => {
              setMode("composition");
              setHoverIdx(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "composition"
                ? "bg-surface text-ink shadow-sm border border-line"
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "balance"
                ? "bg-surface text-ink shadow-sm border border-line"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <TrendLineIcon className="w-3.5 h-3.5" />
            Balance Curve
          </button>
        </div>
      </div>

      {/* Main Plotting Area — fills available height cleanly */}
      <div className="px-6 py-4 flex flex-col flex-1 min-h-0 gap-3">
        {count === 0 ? (
          <div className="flex-1 min-h-[280px] rounded-lg border border-dashed border-line flex items-center justify-center text-sm text-ink-muted">
            No installments match the active filter criteria.
          </div>
        ) : (
          <div
            className="relative flex-1 flex flex-col min-h-0 w-full"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Compact Legend Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary font-medium">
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
                        Interest Due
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
                      Balance (Principal)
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
                      Total O/S (incl. Due)
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] text-ink-muted">
                Hover month to inspect
              </span>
            </div>

            {/* Responsive Full-Area SVG Stage */}
            <div className="flex-1 min-h-[280px] rounded-lg bg-surface flex items-center">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-full max-h-[540px] select-none overflow-visible block"
                role="img"
                aria-label={
                  mode === "composition"
                    ? "Monthly Principal, Interest, and Interest Due stacked bar chart"
                    : "Balance and Total Outstanding trajectory chart"
                }
              >
                <defs>
                  <linearGradient id="amortSkyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      style={{
                        stopColor: "rgb(var(--color-sky-primary))",
                        stopOpacity: 0.28,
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
                        stroke={t === 0 ? "rgb(var(--color-line-strong))" : "rgb(var(--color-line))"}
                        strokeWidth={t === 0 ? 1.2 : 0.9}
                        strokeDasharray={t === 0 ? undefined : "4 4"}
                      />
                      <text
                        x={PAD.left - 10}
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
                  /* Stacked Bars — Powder Blue Principal & Steel Blue Interest */
                  filteredSchedule.map((row, i) => {
                    const slotW = INNER_W / count;
                    const maxBarW = count <= 4 ? 64 : count <= 8 ? 50 : 40;
                    const barW = Math.max(4, Math.min(maxBarW, slotW * 0.64));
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
                        style={{ opacity: isDimmed ? 0.38 : 1, transition: "opacity 150ms ease" }}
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
                            fill="rgb(var(--color-light-blue))"
                            fillOpacity="0.65"
                          />
                        )}
                        {pH > 0 && (
                          <rect
                            x={x}
                            y={yP}
                            width={barW}
                            height={pH}
                            rx={barW > 12 ? 3 : 0}
                            fill="rgb(var(--color-sky-primary))"
                          />
                        )}
                        {iH > 0 && (
                          <rect
                            x={x}
                            y={yI}
                            width={barW}
                            height={Math.max(2, iH - 1.5)}
                            rx={barW > 12 ? 3 : 0}
                            fill="rgb(var(--color-deep-blue))"
                          />
                        )}
                        {dH > 0 && (
                          <rect
                            x={x}
                            y={yD}
                            width={barW}
                            height={Math.max(2, dH - 1.5)}
                            rx={barW > 12 ? 3 : 0}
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
                  /* Balance Curve — Steel Blue line + subtle transparent Powder Blue gradient */
                  <g>
                    {curveData.areaPath && (
                      <path d={curveData.areaPath} fill="url(#amortSkyAreaGrad)" />
                    )}
                    <path
                      d={curveData.osPath}
                      fill="none"
                      stroke={
                        totalOverdue > 0
                          ? "rgb(var(--color-crimson))"
                          : "rgb(var(--color-sky-primary))"
                      }
                      strokeWidth="2.1"
                      strokeDasharray={totalOverdue > 0 ? undefined : "6 4"}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={curveData.balancePath}
                      fill="none"
                      stroke="rgb(var(--color-deep-blue))"
                      strokeWidth="2.8"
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
                              strokeWidth="1.2"
                              strokeDasharray="3 3"
                            />
                          )}
                          {(count <= 24 || isHovered) && (
                            <>
                              <circle
                                cx={pt.x}
                                cy={pt.yBal}
                                r={isHovered ? 5.5 : 3.4}
                                fill="rgb(var(--color-surface))"
                                stroke="rgb(var(--color-deep-blue))"
                                strokeWidth="2.4"
                              />
                              {pt.row.interestDue > 0 && (
                                <circle
                                  cx={pt.x}
                                  cy={pt.yOS}
                                  r={isHovered ? 5.2 : 3.4}
                                  fill="rgb(var(--color-crimson))"
                                  stroke="rgb(var(--color-surface))"
                                  strokeWidth="1.6"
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

            {/* Floating Glass Inspection Tooltip (edge-clamped inside plot bounds) */}
            {activeRow && (
              <div
                className={`pointer-events-none absolute top-10 z-20 min-w-[225px] rounded-xl glass-float px-4 py-3 text-xs ${
                  tooltipAlignRight ? "right-4" : "left-16"
                }`}
              >
                <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-line">
                  <span className="num font-semibold text-ink">{activeRow.month}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-[0.04em] ${
                      activeRow.status === "Overdue"
                        ? "bg-crimson-soft text-crimson border-crimson-line"
                        : activeRow.status === "No Payment"
                        ? "bg-neutral-status-soft text-neutral-status border-neutral-status-line"
                        : activeRow.status === "Pending"
                        ? "bg-amber-soft text-amber border-amber-line"
                        : "bg-paid-soft text-paid border-paid-line"
                    }`}
                  >
                    {activeRow.status}
                  </span>
                </div>
                <div className="space-y-1.5 num">
                  {activeRow.interestRate !== undefined && (
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-muted">ROI</span>
                      <span className="text-accent font-medium">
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
                    <span className="text-ink-secondary font-medium">Principal</span>
                    <span className="text-ink">{formatINR(activeRow.principal)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-accent font-medium">Interest</span>
                    <span className="text-ink">{formatINR(activeRow.interest)}</span>
                  </div>
                  {activeRow.interestDue > 0 && (
                    <div className="flex justify-between gap-4">
                      <span className="text-crimson font-medium">Int. Due</span>
                      <span className="text-crimson font-semibold">
                        {formatINR(activeRow.interestDue)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 pt-1.5 border-t border-line">
                    <span className="text-ink-muted">Balance</span>
                    <span className="font-medium text-ink">{formatINR(activeRow.balance)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted font-medium">Total O/S</span>
                    <span className="font-semibold text-ink">{formatINR(activeRow.totalOS)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Summary Footer */}
      <div className="px-6 py-4 border-t border-line bg-surface-alt/50 rounded-b-xl shrink-0 space-y-3">
        <div className="h-2 w-full rounded-full overflow-hidden flex bg-light-blue">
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
              title={`Interest Due: ${stats.dPct.toFixed(1)}%`}
            />
          )}
        </div>

        <div className="grid grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-muted font-semibold">
              Total Principal
            </div>
            <div className="num text-base font-semibold text-ink mt-1">
              {formatINR(stats.sumPrincipal)}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-muted font-semibold">
              Total Interest
            </div>
            <div className="num text-base font-semibold text-accent mt-1">
              {formatINR(stats.sumInterest)}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-muted font-semibold">
              Status Mix
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 num text-sm font-medium">
              <span className="text-paid">{stats.paidCount} Paid</span>
              {stats.pendingCount > 0 && (
                <span className="text-amber">{stats.pendingCount} Pend</span>
              )}
              {stats.overdueCount > 0 && (
                <span className="text-crimson font-semibold">{stats.overdueCount} Ovd</span>
              )}
              {stats.noPaymentCount > 0 && (
                <span className="text-neutral-status font-semibold">{stats.noPaymentCount} NP</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
