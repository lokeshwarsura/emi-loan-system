import { useMemo } from "react";
import {
  formatRate,
  getRatePeriod,
  INTEREST_RATE_SCHEDULE,
} from "../utils/loanMath";
import { CalendarIcon } from "./Icons";

export default function InterestRateHistory({ schedule, autoPeriodicRate }) {
  const periodStats = useMemo(() => {
    const counts = {};
    let transitions = 0;

    for (const row of schedule) {
      if (row.rateChanged) transitions += 1;
      if (!row.emiDate) continue;
      const period = getRatePeriod(row.emiDate);
      if (period) {
        counts[period.id] = (counts[period.id] || 0) + 1;
      }
    }

    return { counts, transitions };
  }, [schedule]);

  const activePeriodCount = Object.keys(periodStats.counts).length;

  return (
    <section className="animate-fade-up stagger-3 print-panel rounded-xl border border-line bg-surface shadow-ledger overflow-hidden mb-6">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface-alt/35">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-brass-soft border border-brass/25 text-brass">
            <CalendarIcon className="w-3.5 h-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink tracking-tight leading-tight">
              Interest Rate History
            </h2>
            <p className="text-[11px] text-ink-muted">
              Automatic date-aware rate bands fed into the existing EMI calculation engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {autoPeriodicRate && activePeriodCount > 0 && (
            <span className="num inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-line bg-surface text-ink-secondary">
              {activePeriodCount} {activePeriodCount === 1 ? "band" : "bands"} active
              {periodStats.transitions > 0 && ` · ${periodStats.transitions} ${periodStats.transitions === 1 ? "reset" : "resets"}`}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.08em] border ${
              autoPeriodicRate
                ? "border-accent/25 bg-accent-soft text-accent"
                : "border-line bg-surface-alt text-ink-muted"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                autoPeriodicRate ? "bg-accent" : "bg-ink-muted"
              }`}
            />
            {autoPeriodicRate ? "Auto Periodic Active" : "Fixed Manual Mode"}
          </span>
        </div>
      </div>

      {/* Period Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line">
        {INTEREST_RATE_SCHEDULE.map((period) => {
          const count = periodStats.counts[period.id] || 0;
          const isApplied = autoPeriodicRate && count > 0;
          const isCurrent = period.to === null;

          return (
            <div
              key={period.id}
              className={`relative px-5 py-4 flex flex-col justify-between gap-2.5 transition-colors ${
                isApplied
                  ? "bg-accent-soft/25"
                  : "bg-surface hover:bg-surface-alt/30"
              }`}
            >
              {isApplied && (
                <span
                  className="absolute top-0 left-0 right-0 h-[2px] bg-accent"
                  aria-hidden="true"
                />
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="num text-[11px] font-medium text-ink-muted">
                  {period.fromLabel} — {period.toLabel}
                </span>
                {isCurrent && (
                  <span className="text-[9px] font-semibold uppercase tracking-[0.1em] px-1.5 py-0.5 rounded bg-brass-soft text-brass border border-brass/25">
                    Current
                  </span>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`num text-2xl font-semibold tracking-tight ${
                    isApplied ? "text-accent" : "text-ink"
                  }`}
                >
                  {formatRate(period.rate)}
                </span>
                <span
                  className={`num text-[11px] font-medium ${
                    isApplied ? "text-accent" : "text-ink-muted"
                  }`}
                >
                  {isApplied
                    ? `${count} ${count === 1 ? "mo" : "mos"} applied`
                    : autoPeriodicRate
                    ? "Not in range"
                    : "Reference"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
