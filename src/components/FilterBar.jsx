import { useState } from "react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  FilterIcon,
  LayersIcon,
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
  const activeCustomSet = new Set(selectedMonths.map((m) => m.trim()).filter(Boolean));

  const handleBulkSubmit = (e) => {
    e.preventDefault();
    onApplyBulkEMI();
  };

  return (
    <section className="print-hidden animate-fade-up stagger-3 rounded-xl border border-line bg-surface shadow-ledger overflow-hidden mb-6">
      {/* Toolbar Header */}
      <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface-alt/35">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-surface border border-line text-ink-secondary">
            <FilterIcon className="w-3.5 h-3.5" />
          </span>
          <h2 className="text-sm font-semibold text-ink tracking-tight">
            Filters &amp; Bulk Revision
          </h2>
          <span className="num inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-line bg-surface text-ink-secondary">
            {filteredSchedule.length} / {schedule.length} months
          </span>
          {isFiltered && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-[0.08em] bg-brass-soft text-brass border border-brass/25">
              Active Filter
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetFilters}
            disabled={!isFiltered && !fromMonth && !toMonth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:border-line-strong transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcwIcon className="w-3.5 h-3.5" />
            Reset Filter
          </button>
          {isFiltered && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent text-[#FFFEFB] text-xs font-semibold hover:bg-accent-hover transition-colors"
            >
              Back To Full Schedule
            </button>
          )}
        </div>
      </div>

      {/* Filters Grid */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        {/* Start-to-End Range Filter */}
        <div className="lg:col-span-5">
          <div className="flex items-center justify-between mb-2">
            <label className="text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary">
              Start To End Range
            </label>
            {(fromMonth || toMonth) && !(fromMonth && toMonth) && (
              <span className="text-[10px] text-brass font-medium">
                Select both endpoints
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Select start month"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="num flex-1 min-w-0 px-3 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs sm:text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
            >
              <option value="">Start Month</option>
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
              className="num flex-1 min-w-0 px-3 py-2 rounded-lg border border-line bg-canvas/60 text-ink text-xs sm:text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all"
            >
              <option value="">End Month</option>
              {schedule.map((row) => (
                <option key={row.id} value={row.month}>
                  {row.month}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Random Month Filter */}
        <div className="lg:col-span-7 lg:border-l lg:border-line lg:pl-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-[11px] uppercase tracking-[0.12em] font-semibold text-ink-secondary">
              Custom Random Months
            </label>
            <div className="flex items-center gap-2">
              {schedule.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowQuickPick((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:text-accent-hover transition-colors"
                >
                  Quick Pick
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
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-line bg-surface-alt/60 hover:bg-surface-alt text-[11px] font-semibold text-ink-secondary hover:text-ink transition-colors"
              >
                <PlusIcon className="w-3 h-3" />
                Add Month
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
                  className={`num w-28 sm:w-32 px-3 py-2 text-xs sm:text-sm font-medium border border-line bg-canvas/60 text-ink focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 transition-all ${
                    selectedMonths.length > 1 ? "rounded-l-lg border-r-0" : "rounded-lg"
                  }`}
                />
                {selectedMonths.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveMonthBox(index)}
                    aria-label={`Remove custom month ${index + 1}`}
                    className="inline-flex items-center justify-center px-2 py-2.5 rounded-r-lg border border-line bg-surface-alt/70 text-ink-muted hover:text-crimson hover:bg-crimson-soft transition-colors"
                  >
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Collapsible One-Click Month Chips */}
          {showQuickPick && schedule.length > 0 && (
            <div className="mt-3 pt-3 border-t border-line/70 flex flex-wrap gap-1.5 max-h-28 overflow-y-auto ledger-scroll pr-1">
              {schedule.map((row) => {
                const selected = activeCustomSet.has(row.month);
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onToggleMonthChip(row.month)}
                    className={`num px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      selected
                        ? "border-accent bg-accent text-[#FFFEFB]"
                        : "border-line bg-surface-alt/40 text-ink-secondary hover:border-line-strong hover:text-ink"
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

      {/* Bulk Revise EMI Inset Strip */}
      {schedule.length > 0 && (
        <form
          onSubmit={handleBulkSubmit}
          className="px-5 py-3.5 border-t border-line bg-accent-soft/45 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-accent/15 text-accent shrink-0 mt-0.5 sm:mt-0">
              <LayersIcon className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ink">
                Bulk Revise EMI in Filtered Range
              </div>
              <p className="text-[11px] text-ink-secondary">
                Applies to all{" "}
                <span className="num font-semibold text-accent">
                  {filteredSchedule.length}
                </span>{" "}
                matching {filteredSchedule.length === 1 ? "month" : "months"}. Entering{" "}
                <span className="num font-semibold">0</span> marks them as Overdue.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <span className="num pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center text-xs font-semibold text-ink-muted">
                ₹
              </span>
              <input
                type="number"
                aria-label="New bulk EMI amount"
                placeholder="New EMI"
                value={bulkEMI}
                onChange={(e) => setBulkEMI(e.target.value)}
                className="num no-spinner w-36 pl-7 pr-3 py-2 rounded-lg border border-line-strong bg-surface text-ink text-sm font-medium focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={filteredSchedule.length === 0 || !bulkEMI}
              className="px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-[#FFFEFB] text-xs font-semibold whitespace-nowrap shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Apply to {filteredSchedule.length} {filteredSchedule.length === 1 ? "Month" : "Months"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
