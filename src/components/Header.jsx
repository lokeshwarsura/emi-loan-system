import { useEffect, useRef, useState } from "react";
import {
  BrandMark,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LockIcon,
  MoonIcon,
  PrinterIcon,
  SettingsIcon,
  SunIcon,
} from "./Icons";

export default function Header({
  totalOverdue,
  isPenal = false,
  hasSchedule,
  canExport = hasSchedule,
  activeView = "scheduler",
  darkMode,
  onToggleTheme,
  user = null,
  onOpenSecuritySettings,
  onLogout,
  onLock,
  onPrint,
  onExportCSV,
  onExportXLSX,
  onExportPDF,
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [settingsOpen]);

  const isArrears = totalOverdue > 0;
  const viewLabel =
    activeView === "outstanding" ? "outstanding statement" : "EMI schedule";

  return (
    <header className="print-hidden sticky top-0 z-40 royal-header">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Royal Blue & Deep Indigo Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark variant="light" className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          <div className="flex items-baseline gap-3 min-w-0">
            <span className="font-heading font-semibold text-white text-[13px] sm:text-[15px] lg:text-[16px] leading-none whitespace-nowrap truncate">
              Loan Outstanding Statement
            </span>
            <span
              className="hidden sm:inline-block h-3.5 w-px bg-gold/60 self-center"
              aria-hidden="true"
            />
            <span className="hidden sm:inline-block text-[12px] font-medium text-white/80 leading-none whitespace-nowrap">
              EMI Servicing
            </span>
          </div>
        </div>

        {/* Subtle Status & Compact Utility Actions */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          {isPenal && (
            <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-200/35 text-xs font-medium text-rose-50 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-200" />
              Penal case · 11.00%
            </span>
          )}

          {hasSchedule && (
            <span
              className={`hidden md:inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap ${
                isArrears
                  ? "bg-rose-500/20 border-rose-200/35 text-rose-50"
                  : "bg-white/10 border-white/20 text-emerald-100"
              }`}
            >
              <span className="relative flex h-1.5 w-1.5">
                {isArrears && (
                  <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-rose-200" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                    isArrears ? "bg-rose-200" : "bg-emerald-300"
                  }`}
                />
              </span>
              {isArrears ? "Arrears active" : "Performing"}
            </span>
          )}

          <span
            className="hidden md:inline-block h-4 w-px bg-white/20"
            aria-hidden="true"
          />

          {/* Compact Statement Actions */}
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/20 bg-white/10 p-0.5">
            <button
              type="button"
              onClick={onPrint}
              disabled={!canExport}
              title={`Print ${viewLabel} (A4)`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PrinterIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <span className="w-px h-3.5 bg-white/20" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportCSV}
              disabled={!canExport}
              title={`Export ${viewLabel} as CSV`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <DownloadIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">CSV</span>
            </button>
            <span className="w-px h-3.5 bg-white/20" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportXLSX}
              disabled={!canExport}
              title={`Export ${viewLabel} as Excel (.xlsx)`}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-xs font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileSpreadsheetIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">XLSX</span>
            </button>
            <span className="w-px h-3.5 bg-white/20" aria-hidden="true" />
            <button
              type="button"
              onClick={onExportPDF}
              disabled={!canExport}
              title={`Export ${viewLabel} as PDF`}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-md text-xs font-semibold bg-white text-[#302D83] hover:bg-[#EAF2FF] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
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
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-colors"
          >
            {darkMode ? (
              <SunIcon className="w-3.5 h-3.5" />
            ) : (
              <MoonIcon className="w-3.5 h-3.5" />
            )}
          </button>

          {onOpenSecuritySettings && (
            <div ref={settingsRef} className="relative">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-label="Settings"
                aria-haspopup="menu"
                aria-expanded={settingsOpen}
                title="Settings"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-colors"
              >
                <SettingsIcon className="w-3.5 h-3.5" />
              </button>

              {settingsOpen && (
                <div
                  role="menu"
                  aria-label="Settings menu"
                  className="absolute right-0 mt-2 w-56 rounded-xl bg-surface border border-line shadow-ledger-lg overflow-hidden z-50"
                >
                  <div className="px-3.5 py-2 border-b border-line bg-surface-subtle">
                    <div className="text-[10px] font-semibold tracking-wider uppercase text-ink-muted">
                      Settings · Security
                    </div>
                    {user?.username && (
                      <div className="text-xs font-semibold text-ink truncate mt-0.5">
                        {user.username}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSettingsOpen(false);
                      onOpenSecuritySettings();
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs font-medium text-ink hover:bg-soft-blue hover:text-indigo transition-colors"
                  >
                    <LockIcon className="w-3.5 h-3.5 text-royal shrink-0" />
                    <span>Security Settings</span>
                  </button>
                  {onLogout && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSettingsOpen(false);
                        onLogout();
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs font-medium text-crimson border-t border-line hover:bg-crimson-soft transition-colors"
                    >
                      <span>Log out</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {onLock && (
            <button
              type="button"
              onClick={onLock}
              aria-label="Lock application"
              title="Lock Loan Outstanding Statement"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-colors"
            >
              <LockIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
