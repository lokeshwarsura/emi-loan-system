import { useState } from "react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  PlusIcon,
  RotateCcwIcon,
  XIcon,
} from "./Icons";

export default function FilterBar({
  schedule,
  filteredSchedule,
  fromMonth,
  setFromMonth,
  toMonth,
  setToMonth,
  selectedMonths,
  onAddMonthBox,
  onUpdateSelectedMonth,
  onRemoveMonthBox,
  onToggleMonthChip,
  onResetFilters,
  bulkEMI,
  setBulkEMI,
  onApplyBulkEMI,
}) {
  const [showQuickPick, setShowQuickPick] = useState(false);

  const hasRangeFilter = Boolean(fromMonth && toMonth);
  const hasCustomFilter = selectedMonths.some((m) => m.trim() !== "");
  const isFiltered = hasRangeFilter || hasCustomFilter;
  const activeCustomSet = new Set(
    selectedMonths.map((m) => m.trim()).filter(Boolean)
  );

  const handleBulkSubmit = (e) => {
    e.preventDefault();
    onApplyBulkEMI();
  };

  return (
    <section className="print-hidden bg-surface-subtle border-b border-line">
      {/* Toolbar Header */}
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="font-heading text-[15px] font-semibold text-ink">
            Filters &amp; bulk revision
          </h2>
          <span className="num text-xs text-ink-muted">
            {filteredSchedule.length} of {schedule.length} installments
          </span>
          {isFiltered && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-soft-blue text-ink border border-powder-blue">
              Filtered
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetFilters}
            disabled={!isFiltered && !fromMonth && !toMonth}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-light-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcwIcon className="w-3.5 h-3.5" />
            Reset
          </button>
          {isFiltered && (
            <button
              type="button"
              onClick={onResetFilters}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-deep-blue text-surface text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Show full schedule
            </button>
          )}
        </div>
      </div>

      {/* Filters Grid */}
      <div className="px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Start-to-End Range */}
        <div className="lg:col-span-5">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-ink-secondary">
              Date range
            </label>
            {(fromMonth || toMonth) && !(fromMonth && toMonth) && (
              <span className="text-xs text-amber font-medium">
                Select both months
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Select start month"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="field-control num flex-1 min-w-0 px-3 rounded-lg text-[13px] font-medium"
            >
              <option value="">Start month</option>
              {schedule.map((row) => (
                <option key={row.id} value={row.month}>
                  {row.month}
                </option>
              ))}
            </select>

            <span className="shrink-0 text-ink-muted" aria-hidden="true">
              <ArrowRightIcon className="w-4 h-4" />
            </span>

            <select
              aria-label="Select end month"
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="field-control num flex-1 min-w-0 px-3 rounded-lg text-[13px] font-medium"
            >
              <option value="">End month</option>
              {schedule.map((row) => (
                <option key={row.id} value={row.month}>
                  {row.month}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Random Months */}
        <div className="lg:col-span-7 lg:border-l lg:border-line lg:pl-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-medium text-ink-secondary">
              Specific months
            </label>
            <div className="flex items-center gap-3">
              {schedule.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowQuickPick((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
                >
                  Quick pick
                  <ChevronDownIcon
                    className={`w-3.5 h-3.5 transition-transform ${
                      showQuickPick ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={onAddMonthBox}
                className="h-7 inline-flex items-center gap-1 px-2.5 rounded-md border border-line bg-surface hover:bg-light-blue text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
              >
                <PlusIcon className="w-3 h-3" />
                Add month
              </button>
            </div>
          </div>

          <datalist id="schedule-months-datalist">
            {schedule.map((row) => (
              <option key={row.id} value={row.month} />
            ))}
          </datalist>

          <div className="flex flex-wrap gap-2">
            {selectedMonths.map((month, index) => (
              <div key={index} className="inline-flex items-center">
                <input
                  type="text"
                  list="schedule-months-datalist"
                  placeholder="Eg: Jan 25"
                  aria-label={`Custom month ${index + 1}`}
                  value={month}
                  onChange={(e) => onUpdateSelectedMonth(index, e.target.value)}
                  className={`field-control num w-32 px-3 text-[13px] font-medium ${
                    selectedMonths.length > 1
                      ? "rounded-l-lg border-r-0"
                      : "rounded-lg"
                  }`}
                />
                {selectedMonths.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveMonthBox(index)}
                    aria-label={`Remove custom month ${index + 1}`}
                    className="h-10 inline-flex items-center justify-center px-2.5 rounded-r-lg border border-line bg-surface-alt text-ink-muted hover:text-crimson hover:bg-crimson-soft transition-colors"
                  >
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {showQuickPick && schedule.length > 0 && (
            <div className="mt-3 pt-3 border-t border-line flex flex-wrap gap-1.5 max-h-28 overflow-y-auto ledger-scroll pr-1">
              {schedule.map((row) => {
                const selected = activeCustomSet.has(row.month);
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onToggleMonthChip(row.month)}
                    className={`num h-7 px-2.5 rounded-md text-xs font-medium border transition-colors ${
                      selected
                        ? "border-deep-blue bg-deep-blue text-surface"
                        : "border-line bg-surface text-ink-secondary hover:bg-soft-blue/70 hover:text-ink"
                    }`}
                  >
                    {row.month}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bulk Revise EMI Row */}
      {schedule.length > 0 && (
        <form
          onSubmit={handleBulkSubmit}
          className="px-6 py-4 border-t border-line bg-surface-alt/60 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">
              Bulk revise EMI
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Applies to{" "}
              <span className="num font-semibold text-ink">
                {filteredSchedule.length}
              </span>{" "}
              matching {filteredSchedule.length === 1 ? "month" : "months"}. Entering{" "}
              <span className="num font-medium text-ink">0</span> marks them overdue.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <span className="num pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center text-xs text-ink-muted">
                ₹
              </span>
              <input
                type="number"
                aria-label="New bulk EMI amount"
                placeholder="New EMI"
                value={bulkEMI}
                onChange={(e) => setBulkEMI(e.target.value)}
                className="field-control num no-spinner w-36 pl-7 pr-3 rounded-lg text-[13px] font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={filteredSchedule.length === 0 || !bulkEMI}
              className="h-10 px-4 rounded-lg bg-deep-blue hover:opacity-90 text-surface text-xs font-semibold whitespace-nowrap transition-opacity disabled:opacity-35 disabled:cursor-not-allowed"
            >
              Apply to {filteredSchedule.length} {filteredSchedule.length === 1 ? "month" : "months"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
