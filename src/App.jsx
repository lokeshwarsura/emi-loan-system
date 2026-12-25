import { useEffect, useMemo, useState } from "react";
import AmortizationCharts from "./components/AmortizationCharts";
import FilterBar from "./components/FilterBar";
import Header from "./components/Header";
import KpiStrip from "./components/KpiStrip";
import LoanForm from "./components/LoanForm";
import OutstandingHistory from "./components/OutstandingHistory";
import PinScreen from "./components/PinScreen";
import ScheduleTable from "./components/ScheduleTable";
import { getInactivityTimeoutMs } from "./utils/pinAccess";
import {
  buildOutstandingHistory,
  buildSchedule,
  buildStatementReference,
  calculateEMI,
  computeStatementSummary,
  exportScheduleCSV,
  exportSchedulePDF,
  exportScheduleXLSX,
  filterSchedule,
  formatRate,
  recalculateScheduleRows,
} from "./utils/loanMath";
import {
  evaluateInterestPolicy,
  getDefaultSubcategory,
} from "./utils/loanPolicy";

const DEFAULT_LOAN = {
  loanAmount: 100000,
  interestRate: 11,
  tenure: 12,
  startMonth: "2025-01-01",
  autoPeriodicRate: true,
  loanCategory: "HOUSE",
  loanSubcategory: "HOUSE_CONSTRUCTION",
  applicationDate: "2025-01-01",
  loanStartDate: "2025-01-01",
  caseType: "normal",
};

function getInitialTheme() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem("meridian-theme") === "dark";
  } catch {
    return false;
  }
}

export default function App() {
  // THEME (shared across PIN screen and unlocked workspace)
  const [darkMode, setDarkMode] = useState(getInitialTheme);
  // In-memory unlock flag only — refreshing the page always requires PIN entry again
  const [isUnlocked, setIsUnlocked] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      window.localStorage.setItem("meridian-theme", darkMode ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  // Optional inactivity auto-lock while unlocked
  useEffect(() => {
    if (!isUnlocked) return;
    const timeoutMs = getInactivityTimeoutMs();
    if (timeoutMs <= 0) return;

    let timerId = window.setTimeout(() => setIsUnlocked(false), timeoutMs);
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsUnlocked(false), timeoutMs);
    };

    const events = ["pointerdown", "keydown", "touchstart", "scroll"];
    events.forEach((evt) =>
      window.addEventListener(evt, resetTimer, { passive: true })
    );

    return () => {
      window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [isUnlocked]);

  const handleLock = () => setIsUnlocked(false);

  if (!isUnlocked) {
    return (
      <PinScreen
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onUnlock={() => setIsUnlocked(true)}
      />
    );
  }

  return (
    <LedgerWorkspace
      darkMode={darkMode}
      onToggleTheme={() => setDarkMode((d) => !d)}
      onLock={handleLock}
    />
  );
}

function LedgerWorkspace({ darkMode, onToggleTheme, onLock }) {

  // LOAN DETAILS
  const [loanAmount, setLoanAmount] = useState(DEFAULT_LOAN.loanAmount);
  const [interestRate, setInterestRate] = useState(DEFAULT_LOAN.interestRate);
  const [tenure, setTenure] = useState(DEFAULT_LOAN.tenure);
  const [startMonth, setStartMonth] = useState(DEFAULT_LOAN.startMonth);
  const [autoPeriodicRate, setAutoPeriodicRate] = useState(
    DEFAULT_LOAN.autoPeriodicRate
  );
  const [loanCategory, setLoanCategory] = useState(DEFAULT_LOAN.loanCategory);
  const [loanSubcategory, setLoanSubcategory] = useState(
    DEFAULT_LOAN.loanSubcategory
  );
  const [applicationDate, setApplicationDate] = useState(
    DEFAULT_LOAN.applicationDate
  );
  const [loanStartDate, setLoanStartDate] = useState(
    DEFAULT_LOAN.loanStartDate
  );
  const [caseType, setCaseType] = useState(DEFAULT_LOAN.caseType);

  // Track parameters used to generate the currently loaded schedule (UI dirty indicator)
  const [activeParams, setActiveParams] = useState(DEFAULT_LOAN);

  // Centralized Policy Evaluators (draft = live form; active = loaded schedule)
  const draftPolicy = useMemo(
    () =>
      evaluateInterestPolicy({
        loanCategory,
        loanSubcategory,
        applicationDate,
        loanStartDate,
        caseType,
        autoPeriodicRate,
        fallbackRate: interestRate,
      }),
    [
      loanCategory,
      loanSubcategory,
      applicationDate,
      loanStartDate,
      caseType,
      autoPeriodicRate,
      interestRate,
    ]
  );

  const activePolicy = useMemo(
    () =>
      evaluateInterestPolicy({
        loanCategory: activeParams.loanCategory,
        loanSubcategory: activeParams.loanSubcategory,
        applicationDate: activeParams.applicationDate,
        loanStartDate: activeParams.loanStartDate,
        caseType: activeParams.caseType,
        autoPeriodicRate: activeParams.autoPeriodicRate,
        fallbackRate: activeParams.interestRate,
      }),
    [activeParams]
  );

  // EMI SCHEDULE (auto-populated on first load using the centralized policy + existing engine)
  const [initialData] = useState(() => {
    const initialPolicy = evaluateInterestPolicy({
      loanCategory: DEFAULT_LOAN.loanCategory,
      loanSubcategory: DEFAULT_LOAN.loanSubcategory,
      applicationDate: DEFAULT_LOAN.applicationDate,
      loanStartDate: DEFAULT_LOAN.loanStartDate,
      caseType: DEFAULT_LOAN.caseType,
      autoPeriodicRate: DEFAULT_LOAN.autoPeriodicRate,
      fallbackRate: DEFAULT_LOAN.interestRate,
    });
    return buildSchedule(
      DEFAULT_LOAN.loanAmount,
      DEFAULT_LOAN.interestRate,
      DEFAULT_LOAN.tenure,
      DEFAULT_LOAN.startMonth,
      {
        autoPeriodicRate: DEFAULT_LOAN.autoPeriodicRate,
        resolveRate: initialPolicy.resolveRate,
      }
    );
  });
  const [schedule, setSchedule] = useState(initialData.schedule);
  const [originalEMI, setOriginalEMI] = useState(initialData.emi);

  // VIEW SWITCHER ("scheduler" | "outstanding") — preserves all state & edits
  const [activeView, setActiveView] = useState("scheduler");

  // MANUALLY MODIFIED PAYMENT STATUSES (persisted across view switches & regenerations)
  const [manualStatuses, setManualStatuses] = useState({});

  // Category switch resets subcategory to its default cleanly
  const handleCategoryChange = (nextCategory) => {
    setLoanCategory(nextCategory);
    setLoanSubcategory(getDefaultSubcategory(nextCategory));
  };

  // FILTERS
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [selectedMonths, setSelectedMonths] = useState([""]);
  const [bulkEMI, setBulkEMI] = useState("");

  // GENERATE EMI SCHEDULE (defaults newly generated rows to Paid while preserving manual statuses)
  const generateSchedule = () => {
    const { emi, schedule: data } = buildSchedule(
      loanAmount,
      interestRate,
      tenure,
      startMonth,
      {
        autoPeriodicRate,
        resolveRate: draftPolicy.resolveRate,
      }
    );

    const nextPolicy = evaluateInterestPolicy({
      loanCategory,
      loanSubcategory,
      applicationDate,
      loanStartDate,
      caseType,
      autoPeriodicRate,
      fallbackRate: interestRate,
    });

    const hasManualOverrides = Object.keys(manualStatuses).length > 0;
    let finalSchedule = data;
    if (hasManualOverrides) {
      const merged = data.map((row) => {
        const ym = row.emiDate ? row.emiDate.slice(0, 7) : "";
        if (ym && Object.prototype.hasOwnProperty.call(manualStatuses, ym)) {
          return { ...row, status: manualStatuses[ym] };
        }
        return row;
      });
      finalSchedule = recalculateScheduleRows(merged, loanAmount, interestRate, {
        autoPeriodicRate,
        resolveRate: nextPolicy.resolveRate,
      });
    }

    setOriginalEMI(emi);
    setSchedule(finalSchedule);
    setActiveParams({
      loanAmount,
      interestRate,
      tenure,
      startMonth,
      autoPeriodicRate,
      loanCategory,
      loanSubcategory,
      applicationDate,
      loanStartDate,
      caseType,
    });
  };

  // RECALCULATE WRAPPER (preserves exact algorithm with active schedule policy)
  const recalculateSchedule = (updated) => {
    const recalculated = recalculateScheduleRows(
      updated,
      loanAmount,
      interestRate,
      {
        autoPeriodicRate: activeParams.autoPeriodicRate,
        resolveRate: activePolicy.resolveRate,
      }
    );
    setSchedule(recalculated);
  };

  // UPDATE EMI
  const updateEMI = (index, value) => {
    const targetRow = schedule[index];
    const updated = schedule.map((row, idx) => {
      if (idx !== index) return row;
      const emiValue = Number(value);
      const next = { ...row, emi: emiValue };
      if (emiValue === 0) {
        next.status = "Overdue";
      } else if (next.status === "Overdue") {
        next.status = "Paid";
      }
      return next;
    });
    recalculateSchedule(updated);
    if (targetRow?.emiDate) {
      const ym = targetRow.emiDate.slice(0, 7);
      const emiValue = Number(value);
      setManualStatuses((prev) => {
        if (emiValue === 0) return { ...prev, [ym]: "Overdue" };
        if (prev[ym] === "Overdue" || prev[ym] === "No Payment") {
          return { ...prev, [ym]: "Paid" };
        }
        return prev;
      });
    }
  };

  // STATUS CHANGE (syncs across EMI Scheduler & Outstanding Statement and marks as manual)
  const handleStatusChange = (index, value) => {
    const targetRow = schedule[index];
    const updated = schedule.map((row, idx) =>
      idx === index ? { ...row, status: value } : row
    );
    recalculateSchedule(updated);
    if (targetRow?.emiDate) {
      const ym = targetRow.emiDate.slice(0, 7);
      setManualStatuses((prev) => ({ ...prev, [ym]: value }));
    }
  };

  // RECORD STATUS DIRECTLY IN OUTSTANDING STATEMENT (updates shared schedule directly)
  const handleRecordPayment = (ym, status) => {
    const idx = schedule.findIndex(
      (row) => row.emiDate && row.emiDate.slice(0, 7) === ym
    );
    if (idx === -1) return;
    handleStatusChange(idx, status);
  };

  // CUSTOM MONTH FILTER CONTROLS
  const addMonthBox = () => {
    setSelectedMonths((prev) => [...prev, ""]);
  };

  const updateSelectedMonth = (index, value) => {
    setSelectedMonths((prev) => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
  };

  const removeMonthBox = (index) => {
    setSelectedMonths((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleMonthChip = (month) => {
    setSelectedMonths((prev) => {
      if (prev.includes(month)) {
        const next = prev.filter((m) => m !== month);
        return next.length > 0 ? next : [""];
      }
      const emptyIdx = prev.findIndex((m) => m.trim() === "");
      if (emptyIdx !== -1) {
        const next = [...prev];
        next[emptyIdx] = month;
        return next;
      }
      return [...prev, month];
    });
  };

  // RESET FILTERS
  const resetAllFilters = () => {
    setSelectedMonths([""]);
    setFromMonth("");
    setToMonth("");
  };

  // FILTER LOGIC
  const filteredSchedule = useMemo(
    () => filterSchedule(schedule, fromMonth, toMonth, selectedMonths),
    [schedule, fromMonth, toMonth, selectedMonths]
  );

  // APPLY BULK EMI IN FILTERED RANGE
  const applyBulkEMI = () => {
    if (!bulkEMI || isNaN(bulkEMI)) return;

    const revisedEMIValue = Number(bulkEMI);
    const filteredIds = new Set(filteredSchedule.map((r) => r.id));

    const updated = schedule.map((row) => {
      if (filteredIds.has(row.id)) {
        const updatedRow = {
          ...row,
          emi: revisedEMIValue,
        };
        if (revisedEMIValue === 0) {
          updatedRow.status = "Overdue";
        } else if (updatedRow.status === "Overdue") {
          updatedRow.status = "Paid";
        }
        return updatedRow;
      }
      return row;
    });

    recalculateSchedule(updated);
    setManualStatuses((prev) => {
      const next = { ...prev };
      for (const row of schedule) {
        if (filteredIds.has(row.id) && row.emiDate) {
          const ym = row.emiDate.slice(0, 7);
          if (revisedEMIValue === 0) {
            next[ym] = "Overdue";
          } else if (next[ym] === "Overdue" || next[ym] === "No Payment") {
            next[ym] = "Paid";
          }
        }
      }
      return next;
    });
    setBulkEMI("");
  };

  // TOTALS (exact original formulas)
  const totalOverdue = useMemo(
    () => filteredSchedule.reduce((sum, row) => sum + row.interestDue, 0),
    [filteredSchedule]
  );

  const lastBalance =
    filteredSchedule.length > 0
      ? filteredSchedule[filteredSchedule.length - 1].totalOS
      : 0;

  // MONTH-WISE OUTSTANDING HISTORY (starts strictly from EMI Start Date; shares schedule state)
  const outstandingHistory = useMemo(
    () =>
      buildOutstandingHistory(schedule, {
        startMonth: activeParams.startMonth,
        loanAmount: activeParams.loanAmount,
        fallbackRate: activeParams.interestRate,
        resolveRate: activePolicy.resolveRate,
        autoPeriodicRate: activeParams.autoPeriodicRate,
      }),
    [schedule, activeParams, activePolicy]
  );

  // ACTIVE PERIODIC RATE SUMMARY (display-only)
  const rateSummary = useMemo(() => {
    if (activePolicy.isPenal) {
      return {
        label: formatRate(activePolicy.fixedRate),
        sub: "Penal Flat Override",
      };
    }
    if (activePolicy.isFixedByPolicy) {
      return {
        label: formatRate(activePolicy.fixedRate),
        sub: activePolicy.badgeLabel,
      };
    }
    if (!activeParams.autoPeriodicRate || filteredSchedule.length === 0) {
      return { label: null, sub: null };
    }
    const rates = filteredSchedule
      .map((r) => Number(r.interestRate))
      .filter((n) => Number.isFinite(n));
    if (rates.length === 0) return { label: null, sub: null };
    const unique = [...new Set(rates)];
    if (unique.length === 1) {
      return {
        label: formatRate(unique[0]),
        sub: activePolicy.badgeLabel,
      };
    }
    return {
      label: `${formatRate(Math.min(...unique))}–${formatRate(Math.max(...unique))}`,
      sub: `${activePolicy.badgeLabel} · ${unique.length} rates`,
    };
  }, [activeParams.autoPeriodicRate, activePolicy, filteredSchedule]);

  // LIVE PREVIEW EMI (read-only indicator inside LoanForm)
  const previewRate = draftPolicy.resolveRate(startMonth, interestRate);
  const previewEMI = calculateEMI(
    Number(loanAmount),
    previewRate,
    Number(tenure)
  );

  const isDirty =
    Number(loanAmount) !== Number(activeParams.loanAmount) ||
    Number(interestRate) !== Number(activeParams.interestRate) ||
    Number(tenure) !== Number(activeParams.tenure) ||
    startMonth !== activeParams.startMonth ||
    autoPeriodicRate !== activeParams.autoPeriodicRate ||
    loanCategory !== activeParams.loanCategory ||
    loanSubcategory !== activeParams.loanSubcategory ||
    applicationDate !== activeParams.applicationDate ||
    loanStartDate !== activeParams.loanStartDate ||
    caseType !== activeParams.caseType;

  // VIEW-AWARE EXPORT METADATA (read-only over active calculation engine output)
  const activeExportRows =
    activeView === "outstanding" ? outstandingHistory.rows : filteredSchedule;

  const activeStatementSummary = useMemo(
    () => computeStatementSummary(activeExportRows),
    [activeExportRows]
  );

  const statementRef = useMemo(
    () =>
      buildStatementReference({
        loanCategory: activeParams.loanCategory,
        startMonth: activeParams.startMonth,
        tenure: activeParams.tenure,
        viewType: activeView,
      }),
    [activeParams.loanCategory, activeParams.startMonth, activeParams.tenure, activeView]
  );

  // EXPORTS (export active view's underlying dataset cleanly)
  const canExport = activeExportRows.length > 0;
  const buildExportMeta = () => ({
    viewType: activeView,
    loanCategory: activeParams.loanCategory,
    categoryLabel: activePolicy.categoryLabel,
    subcategoryLabel: activePolicy.subcategoryLabel,
    caseType: activeParams.caseType,
    loanAmount: activeParams.loanAmount,
    applicationDate: activeParams.applicationDate,
    loanStartDate: activeParams.loanStartDate,
    startMonth: activeParams.startMonth,
    tenure: activeParams.tenure,
    interestRate: activeParams.interestRate,
    originalEMI,
    rateSummaryLabel: rateSummary.label,
    statementRef,
  });
  const handlePrint = () => window.print();
  const handleExportCSV = () => {
    if (!canExport) return;
    exportScheduleCSV(activeExportRows, buildExportMeta());
  };
  const handleExportXLSX = () => {
    if (!canExport) return;
    exportScheduleXLSX(activeExportRows, buildExportMeta());
  };
  const handleExportPDF = () => {
    if (!canExport) return;
    exportSchedulePDF({
      filteredSchedule: activeExportRows,
      ...buildExportMeta(),
      autoPeriodicRate: activeParams.autoPeriodicRate,
      classificationLabel: activePolicy.classificationLabel,
      policyBadgeLabel: activePolicy.badgeLabel,
    });
  };

  return (
    <div className="relative z-10 min-h-screen flex flex-col">
      <Header
        totalOverdue={totalOverdue}
        isPenal={activePolicy.isPenal}
        hasSchedule={schedule.length > 0}
        canExport={canExport}
        activeView={activeView}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        onLock={onLock}
        onPrint={handlePrint}
        onExportCSV={handleExportCSV}
        onExportXLSX={handleExportXLSX}
        onExportPDF={handleExportPDF}
      />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <KpiStrip
          loanAmount={loanAmount}
          interestRate={interestRate}
          autoPeriodicRate={activeParams.autoPeriodicRate}
          rateSummaryLabel={rateSummary.label}
          rateSummarySub={rateSummary.sub}
          policy={activePolicy}
          applicationDate={activeParams.applicationDate}
          loanStartDate={activeParams.loanStartDate}
          tenure={tenure}
          startMonth={startMonth}
          originalEMI={originalEMI}
          totalOverdue={totalOverdue}
          lastBalance={lastBalance}
          scheduleCount={schedule.length}
          filteredCount={filteredSchedule.length}
          activeView={activeView}
          statementRef={statementRef}
          exportSummary={activeStatementSummary}
        />

        {/* Unified Architectural Split Panel (Parameters Rail + Amortization Stage) */}
        <div className="print-hidden sheet rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-line mb-8">
          <div className="lg:col-span-4">
            <LoanForm
              loanAmount={loanAmount}
              setLoanAmount={setLoanAmount}
              interestRate={interestRate}
              setInterestRate={setInterestRate}
              autoPeriodicRate={autoPeriodicRate}
              setAutoPeriodicRate={setAutoPeriodicRate}
              loanCategory={loanCategory}
              onCategoryChange={handleCategoryChange}
              loanSubcategory={loanSubcategory}
              setLoanSubcategory={setLoanSubcategory}
              applicationDate={applicationDate}
              setApplicationDate={setApplicationDate}
              loanStartDate={loanStartDate}
              setLoanStartDate={setLoanStartDate}
              setCaseType={setCaseType}
              tenure={tenure}
              setTenure={setTenure}
              startMonth={startMonth}
              setStartMonth={setStartMonth}
              policy={draftPolicy}
              onGenerate={generateSchedule}
              isDirty={isDirty}
              previewEMI={previewEMI}
            />
          </div>
          <div className="lg:col-span-8 flex flex-col h-full">
            <AmortizationCharts
              filteredSchedule={filteredSchedule}
              totalOverdue={totalOverdue}
            />
          </div>
        </div>

        {/* Full-Width Selective Glass View Selector */}
        <div className="print-hidden mb-6 w-full flex flex-col items-center justify-center gap-2">
          <div
            role="tablist"
            aria-label="Statement view selector"
            className="flex flex-col sm:flex-row w-full justify-center items-stretch sm:h-[56px] rounded-[12px] glass-card p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "scheduler"}
              onClick={() => setActiveView("scheduler")}
              className={`sm:flex-1 min-w-0 h-[48px] sm:h-full flex items-center justify-center gap-2.5 px-4 rounded-[9px] text-[15px] whitespace-nowrap transition-all ${
                activeView === "scheduler"
                  ? "bg-soft-blue text-ink font-semibold border border-powder-blue"
                  : "text-ink-muted font-medium border border-transparent hover:text-ink hover:bg-light-blue/70"
              }`}
            >
              <span>EMI Scheduler</span>
              <span
                className={`num text-xs font-medium px-2 py-0.5 rounded-md ${
                  activeView === "scheduler"
                    ? "bg-surface text-ink border border-line"
                    : "bg-surface-alt text-ink-muted"
                }`}
              >
                {filteredSchedule.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "outstanding"}
              onClick={() => setActiveView("outstanding")}
              className={`sm:flex-1 min-w-0 h-[48px] sm:h-full flex items-center justify-center gap-2.5 px-4 rounded-[9px] text-[15px] whitespace-nowrap transition-all ${
                activeView === "outstanding"
                  ? "bg-soft-blue text-ink font-semibold border border-powder-blue"
                  : "text-ink-muted font-medium border border-transparent hover:text-ink hover:bg-light-blue/70"
              }`}
            >
              <span>Outstanding Statement</span>
              <span
                className={`num text-xs font-medium px-2 py-0.5 rounded-md ${
                  activeView === "outstanding"
                    ? "bg-surface text-ink border border-line"
                    : "bg-surface-alt text-ink-muted"
                }`}
              >
                {outstandingHistory.rows.length}
              </span>
            </button>
          </div>
        </div>

        {activeView === "scheduler" ? (
          <div className="print-table-wrap sheet rounded-xl overflow-hidden">
            <FilterBar
              schedule={schedule}
              filteredSchedule={filteredSchedule}
              fromMonth={fromMonth}
              setFromMonth={setFromMonth}
              toMonth={toMonth}
              setToMonth={setToMonth}
              selectedMonths={selectedMonths}
              onAddMonthBox={addMonthBox}
              onUpdateSelectedMonth={updateSelectedMonth}
              onRemoveMonthBox={removeMonthBox}
              onToggleMonthChip={toggleMonthChip}
              onResetFilters={resetAllFilters}
              bulkEMI={bulkEMI}
              setBulkEMI={setBulkEMI}
              onApplyBulkEMI={applyBulkEMI}
            />

            <ScheduleTable
              schedule={schedule}
              filteredSchedule={filteredSchedule}
              originalEMI={originalEMI}
              lastBalance={lastBalance}
              policy={activePolicy}
              manualStatuses={manualStatuses}
              statementRef={statementRef}
              onUpdateEMI={updateEMI}
              onStatusChange={handleStatusChange}
              onResetFilters={resetAllFilters}
              onGenerate={generateSchedule}
            />
          </div>
        ) : (
          <OutstandingHistory
            history={outstandingHistory}
            manualStatuses={manualStatuses}
            statementRef={statementRef}
            onRecordPayment={handleRecordPayment}
          />
        )}
      </main>

      <footer className="print-hidden mt-10 border-t border-line bg-surface/80">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Meridian Ledger · Precision Reducing-Balance EMI Servicing</span>
          <span className="num">Currency: INR (₹) · Monthly Compounding</span>
        </div>
      </footer>
    </div>
  );
}
