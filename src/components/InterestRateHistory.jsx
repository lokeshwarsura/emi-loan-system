import { useMemo } from "react";
import { formatRate } from "../utils/loanMath";
import { CalendarIcon } from "./Icons";

export default function InterestRateHistory({ schedule, policy }) {
  const periodStats = useMemo(() => {
    const counts = {};
    let transitions = 0;

    for (const row of schedule) {
      if (row.rateChanged) transitions += 1;
      if (!row.emiDate || policy.mode !== "periodic") continue;
      const period = policy.resolvePeriod(row.emiDate);
      if (period) {
        counts[period.id] = (counts[period.id] || 0) + 1;
      }
    }

    return { counts, transitions };
  }, [schedule, policy]);

  const activePeriodCount = Object.keys(periodStats.counts).length;
  const gridColsClass =
    policy.schedule.length === 2
      ? "sm:grid-cols-2"
      : "sm:grid-cols-2 xl:grid-cols-4";

  const badgeToneClass = policy.isPenal
    ? "border-crimson-line bg-crimson-soft text-crimson"
    : policy.isFixedByPolicy
    ? "border-sky-primary bg-light-blue text-ink"
    : policy.mode === "periodic"
    ? "border-sky-primary/70 bg-light-blue text-ink"
    : "border-line bg-soft-blue text-ink-muted";

  const dotToneClass = policy.isPenal
    ? "bg-crimson"
    : policy.isFixedByPolicy
    ? "bg-brass"
    : policy.mode === "periodic"
    ? "bg-accent"
    : "bg-ink-muted";

  return (
    <section className="animate-fade-up stagger-3 print-panel glass-card rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface-alt/60">
        <div className="flex items-center gap-3 flex-wrap">
          <span
            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border ${
              policy.isPenal
                ? "bg-crimson-soft border-crimson-line text-crimson"
                : "bg-soft-blue border-powder-blue/70 text-ink"
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink leading-tight">
              {policy.scheduleTitle}
            </h2>
            <p className="text-xs text-ink-muted">
              {policy.classificationLabel} · Fed into existing EMI calculation engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {policy.mode === "periodic" && activePeriodCount > 0 && (
            <span className="num inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-line bg-surface text-ink-secondary">
              {activePeriodCount} {activePeriodCount === 1 ? "band" : "bands"} active
              {periodStats.transitions > 0 &&
                ` · ${periodStats.transitions} ${
                  periodStats.transitions === 1 ? "reset" : "resets"
                }`}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.08em] border ${badgeToneClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${dotToneClass}`} />
            {policy.badgeLabel}
            {policy.isFixedByPolicy && policy.fixedRate !== null
              ? ` · ${formatRate(policy.fixedRate)}`
              : ""}
          </span>
        </div>
      </div>

      {/* Policy Decision Explanation Banner */}
      <div
        className={`px-5 py-2.5 border-b border-line text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
          policy.isPenal
            ? "bg-crimson-soft/35 text-ink"
            : policy.isFixedByPolicy
            ? "bg-brass-soft/35 text-ink"
            : "bg-surface text-ink-secondary"
        }`}
      >
        <span>
          <strong
            className={
              policy.isPenal
                ? "text-crimson"
                : policy.isFixedByPolicy
                ? "text-brass"
                : "text-ink"
            }
          >
            Active Policy:
          </strong>{" "}
          {policy.reason}
        </span>
      </div>

      {/* Period Cards Grid */}
      <div className={`grid grid-cols-1 ${gridColsClass} divide-y sm:divide-y-0 sm:divide-x divide-line`}>
        {policy.schedule.map((period) => {
          const count = periodStats.counts[period.id] || 0;
          const isApplied = policy.mode === "periodic" && count > 0;
          const isCurrent = period.to === null;

          const statusText = isApplied
            ? `${count} ${count === 1 ? "mo" : "mos"} applied`
            : policy.isPenal
            ? "Overridden (Penal)"
            : policy.isFixedByPolicy
            ? `Superseded (${formatRate(policy.fixedRate)})`
            : policy.mode === "periodic"
            ? "Not in range"
            : "Reference";

          return (
            <div
              key={period.id}
              className={`relative px-4 py-3.5 flex flex-col justify-between gap-2.5 transition-colors ${
                isApplied
                  ? "bg-soft-blue/75"
                  : policy.isPenal
                  ? "bg-surface/40 opacity-75"
                  : "bg-surface/45 hover:bg-soft-blue/45"
              }`}
            >
              {isApplied && (
                <span
                  className="absolute top-0 left-0 right-0 h-[2px] bg-sky-primary"
                  aria-hidden="true"
                />
              )}

              <div className="flex items-center justify-between gap-1.5 min-h-[18px]">
                <span className="num text-[10.5px] font-medium text-ink-muted whitespace-nowrap">
                  {period.fromLabel} – {period.toLabel}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`num text-2xl font-semibold leading-none ${
                      isApplied ? "text-accent" : "text-ink"
                    }`}
                  >
                    {formatRate(period.rate)}
                  </span>
                  {isCurrent && (
                    <span className="text-[8.5px] font-semibold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded bg-light-blue text-ink-secondary border border-sky-primary/70 shrink-0 leading-none">
                      Current
                    </span>
                  )}
                </div>
                <span
                  className={`num text-[10.5px] font-medium whitespace-nowrap ${
                    isApplied
                      ? "text-accent"
                      : policy.isPenal
                      ? "text-crimson"
                      : "text-ink-muted"
                  }`}
                >
                  {statusText}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
