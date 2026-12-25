import {
  BrandMark,
  DownloadIcon,
  FileTextIcon,
  MoonIcon,
  PrinterIcon,
  SunIcon,
} from "./Icons";

export default function Header({
  totalOverdue,
  isPenal = false,
  hasSchedule,
  darkMode,
  onToggleTheme,
  onPrint,
  onExportCSV,
  onExportPDF,
}) {
  const isArrears = totalOverdue > 0;

  return (
    <header className="print-hidden sticky top-0 z-40 glass-header">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Identity */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <BrandMark className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-ink text-[14px] sm:text-[15px] leading-none whitespace-nowrap">
                Meridian Ledger
              </span>
              <span className="hidden sm:inline-block h-4 w-px bg-line-strong" aria-hidden="true" />
              <span className="hidden sm:inline-block text-[11px] uppercase tracking-[0.12em] font-medium text-ink-muted leading-none">
                EMI Servicing Desk
              </span>
            </div>
          </div>
        </div>

        {/* Status Pill + Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Penal Override Pill */}
          {isPenal && (
            <div className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-crimson/35 bg-crimson-soft text-crimson text-[11px] font-semibold uppercase tracking-[0.1em]">
              <span className="w-1.5 h-1.5 rounded-full bg-crimson" />
              Penal Case · 11%
            </div>
          )}

          {/* Reactive Account Health Indicator */}
          {hasSchedule && (
            <div
              className={`hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors ${isArrears
                ? "border-crimson-line bg-crimson-soft text-crimson"
                : "border-paid-line bg-paid-soft text-paid"
                }`}
            >
              <span className="relative flex h-2 w-2">
                {isArrears && (
                  <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-crimson" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${isArrears ? "bg-crimson" : "bg-paid"
                    }`}
                />
              </span>
              {isArrears ? "Arrears Active" : "Performing"}
            </div>
          )}

          {/* Export & Print Button Group */}
          <div className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5 sm:p-1">
            <button
              type="button"
              onClick={onPrint}
              disabled={!hasSchedule}
              title="Print Account Statement"
              className="inline-flex items-center gap-2 px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-light-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PrinterIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <span className="w-px h-4 bg-line mx-0.5 sm:mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportCSV}
              disabled={!hasSchedule}
              title="Export filtered schedule to CSV"
              className="inline-flex items-center gap-2 px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-light-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </button>
            <span className="w-px h-4 bg-line mx-0.5 sm:mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportPDF}
              disabled={!hasSchedule}
              title="Export institutional PDF statement"
              className="inline-flex items-center gap-2 px-2 sm:px-3 py-1.5 rounded-md text-xs font-semibold bg-powder-blue text-ink hover:bg-sky-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileTextIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </button>
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? "Switch to Paper Ledger light theme" : "Switch to Obsidian Desk dark theme"}
            title={darkMode ? "Paper Ledger (Light)" : "Obsidian Desk (Dark)"}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-line bg-surface hover:bg-surface-alt text-ink-secondary hover:text-ink transition-colors"
          >
            {darkMode ? (
              <SunIcon className="w-4 h-4" />
            ) : (
              <MoonIcon className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
