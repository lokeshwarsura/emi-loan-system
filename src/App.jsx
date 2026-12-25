import { useEffect, useMemo, useState } from "react";
import AmortizationCharts from "./components/AmortizationCharts";
import FilterBar from "./components/FilterBar";
import Header from "./components/Header";
import InterestRateHistory from "./components/InterestRateHistory";
import KpiStrip from "./components/KpiStrip";
import LoanForm from "./components/LoanForm";
import ScheduleTable from "./components/ScheduleTable";
import {
  buildSchedule,
  calculateEMI,
  exportScheduleCSV,
  exportSchedulePDF,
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
  // THEME
  const [darkMode, setDarkMode] = useState(getInitialTheme);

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

  // GENERATE EMI SCHEDULE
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
    setOriginalEMI(emi);
    setSchedule(data);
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
  };

  // STATUS CHANGE
  const handleStatusChange = (index, value) => {
    const updated = schedule.map((row, idx) =>
      idx === index ? { ...row, status: value } : row
    );
    recalculateSchedule(updated);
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

  // EXPORTS
  const handlePrint = () => window.print();
  const handleExportCSV = () => exportScheduleCSV(filteredSchedule);
  const handleExportPDF = () =>
    exportSchedulePDF({
      filteredSchedule,
      loanAmount,
      interestRate,
      tenure,
      startMonth,
      originalEMI,
      totalOverdue,
      lastBalance,
      autoPeriodicRate: activeParams.autoPeriodicRate,
      rateSummaryLabel: rateSummary.label,
      classificationLabel: activePolicy.classificationLabel,
      caseType: activeParams.caseType,
      applicationDate: activeParams.applicationDate,
      loanStartDate: activeParams.loanStartDate,
      policyBadgeLabel: activePolicy.badgeLabel,
    });

  return (
    <div className="relative z-10 min-h-screen flex flex-col">
      <Header
        totalOverdue={totalOverdue}
        isPenal={activePolicy.isPenal}
        hasSchedule={schedule.length > 0}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onPrint={handlePrint}
        onExportCSV={handleExportCSV}
        onExportPDF={handleExportPDF}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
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
        />

        {/* Asymmetric Origination & Analytics Grid */}
        <div className="print-hidden grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 mb-6 items-stretch">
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
          <div className="lg:col-span-8">
            <AmortizationCharts
              filteredSchedule={filteredSchedule}
              totalOverdue={totalOverdue}
            />
          </div>
        </div>

        <InterestRateHistory
          schedule={schedule}
          policy={activePolicy}
        />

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
          totalOverdue={totalOverdue}
          lastBalance={lastBalance}
          policy={activePolicy}
          onUpdateEMI={updateEMI}
          onStatusChange={handleStatusChange}
          onResetFilters={resetAllFilters}
          onGenerate={generateSchedule}
        />
      </main>

      <footer className="print-hidden mt-8 border-t border-line bg-surface/60">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>Meridian Ledger · Precision Reducing-Balance EMI Servicing</span>
          <span className="num">Currency: INR (₹) · Monthly Compounding</span>
        </div>
      </footer>
    </div>
  );
}
