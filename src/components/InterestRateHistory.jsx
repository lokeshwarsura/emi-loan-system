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
      : "sm:grid-cols-2 lg:grid-cols-4";

  const badgeToneClass = policy.isPenal
    ? "border-crimson/30 bg-crimson-soft text-crimson"
    : policy.isFixedByPolicy
    ? "border-brass/30 bg-brass-soft text-brass"
    : policy.mode === "periodic"
    ? "border-accent/25 bg-accent-soft text-accent"
    : "border-line bg-surface-alt text-ink-muted";

  const dotToneClass = policy.isPenal
    ? "bg-crimson"
    : policy.isFixedByPolicy
    ? "bg-brass"
    : policy.mode === "periodic"
    ? "bg-accent"
    : "bg-ink-muted";

  return (
    <section className="animate-fade-up stagger-3 print-panel rounded-xl border border-line bg-surface shadow-ledger overflow-hidden mb-6">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface-alt/35">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`inline-flex items-center justify-center w-7 h-7 rounded-md border ${
              policy.isPenal
                ? "bg-crimson-soft border-crimson/25 text-crimson"
                : "bg-brass-soft border-brass/25 text-brass"
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink tracking-tight leading-tight">
              {policy.scheduleTitle}
            </h2>
            <p className="text-[11px] text-ink-muted">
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
              className={`relative px-5 py-4 flex flex-col justify-between gap-2.5 transition-colors ${
                isApplied
                  ? "bg-accent-soft/25"
                  : policy.isPenal
                  ? "bg-surface opacity-70"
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
