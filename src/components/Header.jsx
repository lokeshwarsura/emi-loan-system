import {
  BrandMark,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LogOutIcon,
  MoonIcon,
  PrinterIcon,
  SunIcon,
} from "./Icons";

export default function Header({
  totalOverdue,
  isPenal = false,
  hasSchedule,
  canExport = hasSchedule,
  activeView = "scheduler",
  darkMode,
  userName,
  onToggleTheme,
  onSignOut,
  onPrint,
  onExportCSV,
  onExportXLSX,
  onExportPDF,
}) {
  const isArrears = totalOverdue > 0;
  const viewLabel =
    activeView === "outstanding" ? "outstanding statement" : "EMI schedule";

  return (
    <header className="print-hidden sticky top-0 z-40 glass-header">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Refined Private-Banking Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          <div className="flex items-baseline gap-3 min-w-0">
            <span className="font-heading font-semibold text-ink text-[15px] sm:text-[16px] leading-none whitespace-nowrap">
              Meridian Ledger
            </span>
            <span
              className="hidden sm:inline-block h-3.5 w-px bg-line-strong self-center"
              aria-hidden="true"
            />
            <span className="hidden sm:inline-block text-[12px] font-medium text-ink-muted leading-none whitespace-nowrap">
              EMI Servicing
            </span>
          </div>
        </div>

        {/* Subtle Status & Compact Utility Actions */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          {isPenal && (
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-medium text-crimson whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-crimson" />
              Penal case · 11.00%
            </span>
          )}

          {hasSchedule && (
            <span
              className={`hidden md:inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${
                isArrears ? "text-crimson" : "text-paid"
              }`}
            >
              <span className="relative flex h-1.5 w-1.5">
                {isArrears && (
                  <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-crimson" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                    isArrears ? "bg-crimson" : "bg-paid"
                  }`}
                />
              </span>
              {isArrears ? "Arrears active" : "Performing"}
            </span>
          )}

          <span
            className="hidden md:inline-block h-4 w-px bg-line"
            aria-hidden="true"
          />

          {/* Compact Statement Actions (soft-blue accents) */}
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={onPrint}
              disabled={!canExport}
              title={`Print ${viewLabel} (A4)`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-soft-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PrinterIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <span className="w-px h-3.5 bg-line" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportCSV}
              disabled={!canExport}
              title={`Export ${viewLabel} as CSV`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-soft-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <DownloadIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">CSV</span>
            </button>
            <span className="w-px h-3.5 bg-line" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportXLSX}
              disabled={!canExport}
              title={`Export ${viewLabel} as Excel (.xlsx)`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-soft-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileSpreadsheetIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">XLSX</span>
            </button>
            <span className="w-px h-3.5 bg-line" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportPDF}
              disabled={!canExport}
              title={`Export ${viewLabel} as PDF`}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-md text-xs font-semibold bg-soft-blue text-ink border border-powder-blue hover:bg-powder-blue transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileTextIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">PDF</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            title={darkMode ? "Light mode" : "Dark mode"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line bg-surface hover:bg-soft-blue/70 text-ink-secondary hover:text-ink transition-colors"
          >
            {darkMode ? (
              <SunIcon className="w-3.5 h-3.5" />
            ) : (
              <MoonIcon className="w-3.5 h-3.5" />
            )}
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title={userName ? `Sign out (${userName})` : "Sign out"}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line bg-surface hover:bg-crimson-soft/70 hover:border-crimson-line text-ink-secondary hover:text-crimson transition-colors"
            >
              <LogOutIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
