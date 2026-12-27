import { useCallback, useEffect, useMemo, useState } from "react";
import AmortizationCharts from "./components/AmortizationCharts";
import CustomerDetailsPrintModal from "./components/CustomerDetailsPrintModal";
import FilterBar from "./components/FilterBar";
import Header from "./components/Header";
import KpiStrip from "./components/KpiStrip";
import LoanForm from "./components/LoanForm";
import LoginScreen from "./components/LoginScreen";
import OutstandingHistory from "./components/OutstandingHistory";
import PrintFinancialSummary from "./components/PrintFinancialSummary";
import RevisedEmiDetails from "./components/RevisedEmiDetails";
import ScheduleTable from "./components/ScheduleTable";
import SecuritySettingsModal from "./components/SecuritySettingsModal";
import {
  fetchSession,
  lockSession,
  logoutSession,
} from "./utils/authApi";
import {
  buildOutstandingHistory,
  buildSchedule,
  buildStatementReference,
  calculateEMI,
  computeStatementSummary,
  extendSchedule,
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
  loanCategory: "PERSONAL",
  loanSubcategory: getDefaultSubcategory("PERSONAL"),
  applicationDateEnabled: true,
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

// Matches local server-side SESSION_IDLE_MINUTES (15 minutes)
const CLIENT_IDLE_LOCK_MS = 15 * 60 * 1000;

export default function App() {
  // THEME (shared across authentication screen and unlocked workspace)
  const [darkMode, setDarkMode] = useState(getInitialTheme);
  // Server-enforced auth state (fail-closed: never unlocked without server confirmation)
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authStage, setAuthStage] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [authNotice, setAuthNotice] = useState("");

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

  const resetAuthToLogin = useCallback((notice = "") => {
    setIsAuthenticated(false);
    setAuthUser(null);
    setAuthStage(null);
    setAuthNotice(notice);
  }, []);

  // Verify existing HttpOnly server session on initial load & refresh
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetchSession();
      if (!active) return;
      if (res.ok && res.data?.authenticated) {
        setIsAuthenticated(true);
        setAuthUser(res.data.user || null);
        setAuthStage("authenticated");
      } else {
        setIsAuthenticated(false);
        setAuthUser(null);
        setAuthStage(res.data?.stage || null);
        if (res.status === 503 || res.status === 0) {
          setAuthNotice(res.data?.error || "Authentication service unavailable.");
        }
      }
      setAuthChecking(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLock = useCallback(async () => {
    await lockSession();
    resetAuthToLogin("Session locked. Sign in again to continue.");
  }, [resetAuthToLogin]);

  const handleLogout = useCallback(async () => {
    await logoutSession();
    resetAuthToLogin("You have been logged out.");
  }, [resetAuthToLogin]);

  // Client inactivity auto-lock synced with server 15-minute session idle expiry
  useEffect(() => {
    if (!isAuthenticated) return;

    let timerId = window.setTimeout(() => {
      handleLock();
    }, CLIENT_IDLE_LOCK_MS);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        handleLock();
      }, CLIENT_IDLE_LOCK_MS);
    };

    const events = ["pointerdown", "keydown", "touchstart", "scroll"];
    events.forEach((evt) =>
      window.addEventListener(evt, resetTimer, { passive: true })
    );

    return () => {
      window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [handleLock, isAuthenticated]);

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas px-4">
        <div className="rounded-2xl bg-surface border border-line shadow-ledger px-8 py-6 text-center">
          <div className="text-sm font-semibold text-indigo">Loan Outstanding Statement</div>
          <p className="text-xs text-ink-muted mt-1">Verifying secure session…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        key={`${authStage || "login"}:${authNotice}`}
        initialStage={authStage}
        initialNotice={authNotice}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onAuthenticated={(payload) => {
          setAuthNotice("");
          setAuthUser(payload?.user || null);
          setAuthStage("authenticated");
          setIsAuthenticated(true);
        }}
      />
    );
  }

  return (
    <LedgerWorkspace
      user={authUser}
      onUserUpdated={setAuthUser}
      darkMode={darkMode}
      onToggleTheme={() => setDarkMode((d) => !d)}
      onLock={handleLock}
      onLogout={handleLogout}
      onRequireReauth={resetAuthToLogin}
    />
  );
}

function LedgerWorkspace({
  user,
  onUserUpdated,
  darkMode,
  onToggleTheme,
  onLock,
  onLogout,
  onRequireReauth,
}) {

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
  const [applicationDateEnabled, setApplicationDateEnabled] = useState(
    DEFAULT_LOAN.applicationDateEnabled
  );
  const [applicationDate, setApplicationDate] = useState(
    DEFAULT_LOAN.applicationDate
  );
  const [loanStartDate] = useState(DEFAULT_LOAN.loanStartDate);
  const [caseType, setCaseType] = useState(DEFAULT_LOAN.caseType);

  // Track parameters used to generate the currently loaded schedule (UI dirty indicator)
  const [activeParams, setActiveParams] = useState(DEFAULT_LOAN);

  // Effective application dates (empty string when toggle is disabled so
  // revised application-date eligibility rules are never applied).
  const effectiveDraftAppDate = applicationDateEnabled ? applicationDate : "";
  const effectiveActiveAppDate = activeParams.applicationDateEnabled
    ? activeParams.applicationDate
    : "";

  // Centralized Policy Evaluators (draft = live form; active = loaded schedule)
  const draftPolicy = useMemo(
    () =>
      evaluateInterestPolicy({
        loanCategory,
        loanSubcategory,
        applicationDate: effectiveDraftAppDate,
        loanStartDate,
        caseType,
        autoPeriodicRate,
        fallbackRate: interestRate,
      }),
    [
      loanCategory,
      loanSubcategory,
      effectiveDraftAppDate,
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
        applicationDate: effectiveActiveAppDate,
        loanStartDate: activeParams.loanStartDate,
        caseType: activeParams.caseType,
        autoPeriodicRate: activeParams.autoPeriodicRate,
        fallbackRate: activeParams.interestRate,
      }),
    [activeParams, effectiveActiveAppDate]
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
  // Optional: add months past the tenure until the loan is cleared (off by default)
  const [extendTenure, setExtendTenure] = useState(false);
  const [originalEMI, setOriginalEMI] = useState(initialData.emi);

  // VIEW SWITCHER ("outstanding" | "scheduler") — Outstanding Statement is default; preserves all state & edits
  const [activeView, setActiveView] = useState("outstanding");

  // MANUALLY MODIFIED PAYMENT STATUSES (persisted across view switches & regenerations)
  const [manualStatuses, setManualStatuses] = useState({});

  // MANUALLY EDITED EMI AMOUNTS FOR POST-TENURE OUTSTANDING ROWS (not present in schedule)
  const [outstandingEMIOverrides, setOutstandingEMIOverrides] = useState({});

  // PRINT CUSTOMER DETAILS DIALOG (ephemeral per printout; never persisted)
  // "print" | "pdf" | "csv" | "xlsx" | null — all ask for the same member details
  const [printDialog, setPrintDialog] = useState(null);
  const [printCustomerDetails, setPrintCustomerDetails] = useState([]);

  // SECURITY SETTINGS DIALOG
  const [showSecuritySettings, setShowSecuritySettings] = useState(false);

  // REVISED EMI DETAILS (toggleable standalone section; never modifies existing EMI schedule)
  const [revisedEmiEnabled, setRevisedEmiEnabled] = useState(false);
  const [revisedInstalments, setRevisedInstalments] = useState("");
  const [revisedEffectiveMonth, setRevisedEffectiveMonth] = useState("");
  const [revisedPaidOn, setRevisedPaidOn] = useState("");

  // Clear transient print details once browser printing finishes
  useEffect(() => {
    const handleAfterPrint = () => setPrintCustomerDetails([]);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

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
  const [formError, setFormError] = useState("");

  const validateLoanInputs = () => {
    const amount = Number(loanAmount);
    const months = Number(tenure);
    if (!Number.isFinite(amount) || amount <= 0) {
      return "Enter a sanctioned amount greater than ₹0.";
    }
    if (!Number.isInteger(months) || months < 1 || months > 1200) {
      return "Enter a tenure as a whole number of months (1 to 1200).";
    }
    if (!startMonth) return "Select an EMI start date.";
    const startRate = Number(draftPolicy.resolveRate(startMonth, interestRate));
    if (!Number.isFinite(startRate) || startRate <= 0) {
      return "Enter an interest rate greater than 0%.";
    }
    return "";
  };

  const generateSchedule = () => {
    const problem = validateLoanInputs();
    setFormError(problem);
    if (problem) return;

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
      applicationDate: effectiveDraftAppDate,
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

    if (extendTenure) {
      finalSchedule = extendSchedule(finalSchedule, {
        startMonth,
        loanAmount,
        interestRate,
        fallbackEMI: emi,
        statuses: manualStatuses,
        autoPeriodicRate,
        resolveRate: nextPolicy.resolveRate,
      });
    }

    // Drop range filters that point at months the new schedule no longer has
    const monthLabels = new Set(finalSchedule.map((row) => row.month));
    if (
      (fromMonth && !monthLabels.has(fromMonth)) ||
      (toMonth && !monthLabels.has(toMonth))
    ) {
      setFromMonth("");
      setToMonth("");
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
      applicationDateEnabled,
      applicationDate,
      loanStartDate,
      caseType,
    });
  };

  // RECALCULATE WRAPPER (preserves exact algorithm with active schedule parameters & policy)
  const recalculateSchedule = (updated) => {
    const recalculated = recalculateScheduleRows(
      updated,
      activeParams.loanAmount,
      activeParams.interestRate,
      {
        autoPeriodicRate: activeParams.autoPeriodicRate,
        resolveRate: activePolicy.resolveRate,
      }
    );
    setSchedule(extendTenure ? extendActive(recalculated) : recalculated);
  };

  const extendActive = (rows) =>
    extendSchedule(rows, {
      startMonth: activeParams.startMonth,
      loanAmount: activeParams.loanAmount,
      interestRate: activeParams.interestRate,
      fallbackEMI: originalEMI,
      statuses: manualStatuses,
      autoPeriodicRate: activeParams.autoPeriodicRate,
      resolveRate: activePolicy.resolveRate,
    });

  // ENABLE / DISABLE TENURE EXTENSION (applies to the loaded schedule at once)
  const toggleExtension = () => {
    const next = !extendTenure;
    setExtendTenure(next);
    setSchedule(
      next ? extendActive(schedule) : schedule.filter((row) => !row.extended)
    );
    // A range filter may point at an extension month that is about to vanish
    if (!next) {
      setFromMonth("");
      setToMonth("");
    }
  };

  // A new EMI also applies to every later month of the schedule. Months already
  // recorded at ₹0 stay missed, and entering ₹0 affects only the edited month.
  const followingEMI = (row, i, index, emiValue) =>
    i > index && emiValue > 0 && row.emi !== 0
      ? { ...row, emi: emiValue, emiSet: true }
      : row;

  // RESTORE SCHEDULED EMI from the chosen month onwards
  const restoreEMI = (index) => {
    recalculateSchedule(
      schedule.map((row, i) => {
        if (i < index || (i > index && row.emi === 0)) return row;
        const next = { ...row, emi: row.scheduledEMI ?? originalEMI, emiSet: false };
        if (i === index && next.status === "Overdue") next.status = "Paid";
        return next;
      })
    );
    const target = schedule[index];
    if (target?.status === "Overdue" && target.emiDate) {
      setManualStatuses((prev) => ({ ...prev, [target.emiDate.slice(0, 7)]: "Paid" }));
    }
  };

  // UPDATE EMI
  const updateEMI = (index, value) => {
    const targetRow = schedule[index];
    const emiValue = Number(value);
    if (emiValue === targetRow?.emi) return;
    const updated = schedule.map((row, idx) => {
      if (idx !== index) return followingEMI(row, idx, index, emiValue);
      const next = { ...row, emi: emiValue, emiSet: true };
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
      setManualStatuses((prev) => {
        if (emiValue === 0) return { ...prev, [ym]: "Overdue" };
        // Mirrors the row update above, which only clears "Overdue"
        if (targetRow.status === "Overdue") {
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

  // UPDATE EMI FROM OUTSTANDING STATEMENT
  // - Saving ₹0 automatically marks the installment as "No Payment" (unpaid).
  // - Saving a positive amount preserves the existing payment status unchanged.
  const handleUpdateOutstandingEMI = (ym, newEMIValue) => {
    const emiValue = Number(newEMIValue);
    if (!Number.isFinite(emiValue) || emiValue < 0) return;

    const idx = schedule.findIndex(
      (row) => row.emiDate && row.emiDate.slice(0, 7) === ym
    );
    if (idx !== -1) {
      if (emiValue === schedule[idx].emi) return;
      const updated = schedule.map((row, i) => {
        if (i !== idx) return followingEMI(row, i, idx, emiValue);
        return emiValue === 0
          ? { ...row, emi: 0, status: "No Payment", emiSet: true }
          : { ...row, emi: emiValue, emiSet: true };
      });
      recalculateSchedule(updated);
      if (emiValue === 0) {
        setManualStatuses((prev) => ({ ...prev, [ym]: "No Payment" }));
      }
      return;
    }

    // Post-tenure month not in schedule: persist override (status stays No Payment)
    setOutstandingEMIOverrides((prev) => ({ ...prev, [ym]: emiValue }));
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
    if (!bulkEMI || isNaN(bulkEMI) || Number(bulkEMI) < 0) return;

    const revisedEMIValue = Number(bulkEMI);
    const filteredIds = new Set(filteredSchedule.map((r) => r.id));
    const count = filteredIds.size;
    const scope =
      count === schedule.length
        ? `ALL ${count} months`
        : `${count} filtered ${count === 1 ? "month" : "months"}`;
    const note = revisedEMIValue === 0 ? " They will be marked Overdue." : "";
    if (
      !window.confirm(
        `Set the EMI to ₹${revisedEMIValue} for ${scope}?${note} This cannot be undone.`
      )
    ) {
      return;
    }

    const updated = schedule.map((row) => {
      if (filteredIds.has(row.id)) {
        const updatedRow = {
          ...row,
          emi: revisedEMIValue,
          emiSet: true,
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
          } else if (row.status === "Overdue") {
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
        emiOverrides: outstandingEMIOverrides,
      }),
    [schedule, activeParams, activePolicy, outstandingEMIOverrides]
  );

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
    applicationDateEnabled !== activeParams.applicationDateEnabled ||
    (applicationDateEnabled && applicationDate !== activeParams.applicationDate) ||
    caseType !== activeParams.caseType;

  // VIEW-AWARE EXPORT METADATA (single source of truth over active engine output)
  const activeExportRows =
    activeView === "outstanding" ? outstandingHistory.rows : filteredSchedule;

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
    if (!activeParams.autoPeriodicRate || activeExportRows.length === 0) {
      return { label: null, sub: null };
    }
    const rates = activeExportRows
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
  }, [activeParams.autoPeriodicRate, activePolicy, activeExportRows]);

  const activeStatementSummary = useMemo(
    () => computeStatementSummary(activeExportRows),
    [activeExportRows]
  );

  // Authoritative closing figures from the final chronological row of the active view
  const activeClosingTotalOS = activeStatementSummary.closingTotalOS;
  const activeClosingInterestDue = activeStatementSummary.closingInterestDue;

  // Numeric applicable ROI for the active closing balance (feeds existing calculateEMI verbatim)
  const applicableRoiRate = useMemo(() => {
    if (activePolicy.isPenal) return Number(activePolicy.fixedRate);
    if (activePolicy.isFixedByPolicy) return Number(activePolicy.fixedRate);
    if (!activeParams.autoPeriodicRate) return Number(activeParams.interestRate);
    if (activeExportRows.length > 0) {
      const closingRowRate = Number(
        activeExportRows[activeExportRows.length - 1].interestRate
      );
      if (Number.isFinite(closingRowRate)) return closingRowRate;
    }
    return Number(
      activePolicy.resolveRate(activeParams.startMonth, activeParams.interestRate)
    );
  }, [activePolicy, activeParams, activeExportRows]);

  const applicableRoiLabel = Number.isFinite(applicableRoiRate)
    ? formatRate(applicableRoiRate)
    : "—";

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
    applicationDate: effectiveActiveAppDate,
    loanStartDate: activeParams.loanStartDate,
    startMonth: activeParams.startMonth,
    tenure: activeParams.tenure,
    interestRate: activeParams.interestRate,
    originalEMI,
    rateSummaryLabel: rateSummary.label,
    statementRef,
  });
  const handlePrint = () => {
    if (!canExport) return;
    setPrintDialog("print");
  };
  const handleConfirmPrint = (details) => {
    if (printDialog !== "print") {
      setPrintDialog(null);
      downloadStatement(printDialog, details);
      return;
    }
    setPrintCustomerDetails(details);
    setPrintDialog(null);
    // Allow React to commit Customer Information & unmount dialog before print snapshot
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.print();
      });
    });
  };
  const openExportDialog = (format) => {
    if (canExport) setPrintDialog(format);
  };
  const handleExportCSV = () => openExportDialog("csv");
  const handleExportXLSX = () => openExportDialog("xlsx");
  const handleExportPDF = () => openExportDialog("pdf");

  // Same figures the printed Revised EMI block shows (null when disabled)
  const buildRevisedEmi = () => {
    if (!revisedEmiEnabled) return null;
    const count = /^\d+$/.test(revisedInstalments.trim()) ? Number(revisedInstalments) : 0;
    let emi = null;
    if (Number.isSafeInteger(count) && count > 0 && applicableRoiRate > 0 && activeClosingTotalOS >= 0) {
      const value =
        activeClosingTotalOS === 0
          ? 0
          : calculateEMI(activeClosingTotalOS, applicableRoiRate, count);
      if (Number.isFinite(value)) emi = value;
    }
    return {
      instalments: count > 0 ? String(count) : "",
      emi,
      effectiveMonth: revisedEffectiveMonth,
      paidOn: revisedPaidOn,
      roiNote: rateSummary.label?.includes("–") ? applicableRoiLabel : "",
    };
  };

  // Export code (and the PDF fonts) are loaded only when first needed
  const downloadStatement = async (format, details) => {
    const options = {
      ...buildExportMeta(),
      autoPeriodicRate: activeParams.autoPeriodicRate,
      customerDetails: details,
      revisedEmi: buildRevisedEmi(),
    };
    try {
      if (format === "pdf") {
        const { exportSchedulePDF } = await import("./utils/exportPDF");
        await exportSchedulePDF({ filteredSchedule: activeExportRows, ...options });
        return;
      }
      const data = await import("./utils/exportData");
      const run = format === "csv" ? data.exportScheduleCSV : data.exportScheduleXLSX;
      run(activeExportRows, options);
    } catch {
      window.alert("The file could not be created. Reload the page and try again.");
    }
  };

  return (
    <div className="relative z-10 min-h-screen flex flex-col">
      <Header
        totalOverdue={activeClosingInterestDue}
        isPenal={activePolicy.isPenal}
        hasSchedule={schedule.length > 0}
        canExport={canExport}
        activeView={activeView}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        user={user}
        onOpenSecuritySettings={() => setShowSecuritySettings(true)}
        onLogout={onLogout}
        onLock={onLock}
        onPrint={handlePrint}
        onExportCSV={handleExportCSV}
        onExportXLSX={handleExportXLSX}
        onExportPDF={handleExportPDF}
      />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Primary Loan Parameters (53.5%) + Supporting Amortization Profile (46.5%) */}
        <div className="print-hidden grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 items-stretch mb-8">
          <div className="min-w-0 rounded-xl bg-surface border border-line border-t-[3px] border-t-royal shadow-ledger overflow-hidden flex flex-col">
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
              applicationDateEnabled={applicationDateEnabled}
              setApplicationDateEnabled={setApplicationDateEnabled}
              applicationDate={applicationDate}
              setApplicationDate={setApplicationDate}
              setCaseType={setCaseType}
              tenure={tenure}
              setTenure={setTenure}
              startMonth={startMonth}
              setStartMonth={setStartMonth}
              policy={draftPolicy}
              onGenerate={generateSchedule}
              isDirty={isDirty}
              previewEMI={previewEMI}
              error={formError}
              extendTenure={extendTenure}
              onToggleExtension={toggleExtension}
            />
          </div>
          <div className="min-w-0 rounded-xl bg-surface border border-line overflow-hidden flex flex-col">
            <AmortizationCharts
              filteredSchedule={filteredSchedule}
              totalOverdue={totalOverdue}
            />
          </div>
        </div>

        {/* Print-only letterhead, Customer Info & Loan Summary stay at top of Page 1 */}
        <KpiStrip
          section="printHeader"
          loanAmount={activeParams.loanAmount}
          interestRate={activeParams.interestRate}
          autoPeriodicRate={activeParams.autoPeriodicRate}
          rateSummaryLabel={rateSummary.label}
          rateSummarySub={rateSummary.sub}
          policy={activePolicy}
          applicationDateEnabled={activeParams.applicationDateEnabled}
          applicationDate={effectiveActiveAppDate}
          tenure={activeParams.tenure}
          startMonth={activeParams.startMonth}
          originalEMI={originalEMI}
          totalOverdue={activeClosingInterestDue}
          lastBalance={activeClosingTotalOS}
          scheduleCount={schedule.length}
          filteredCount={filteredSchedule.length}
          activeView={activeView}
          statementRef={statementRef}
          exportSummary={activeStatementSummary}
          customerDetails={printCustomerDetails}
        />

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
              aria-selected={activeView === "outstanding"}
              onClick={() => setActiveView("outstanding")}
              className={`sm:flex-1 min-w-0 h-[48px] sm:h-full flex items-center justify-center gap-2.5 px-4 rounded-[9px] text-[15px] whitespace-nowrap transition-colors ${activeView === "outstanding"
                  ? "bg-royal text-white font-semibold border border-royal shadow-sm"
                  : "text-ink-muted font-medium border border-transparent hover:text-indigo hover:bg-soft-blue"
                }`}
            >
              <span>Outstanding Statement</span>
              <span
                className={`num text-xs font-medium px-2 py-0.5 rounded-md ${activeView === "outstanding"
                    ? "bg-white/20 text-white"
                    : "bg-surface-alt text-ink-muted"
                  }`}
              >
                {outstandingHistory.rows.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "scheduler"}
              onClick={() => setActiveView("scheduler")}
              className={`sm:flex-1 min-w-0 h-[48px] sm:h-full flex items-center justify-center gap-2.5 px-4 rounded-[9px] text-[15px] whitespace-nowrap transition-colors ${activeView === "scheduler"
                  ? "bg-royal text-white font-semibold border border-royal shadow-sm"
                  : "text-ink-muted font-medium border border-transparent hover:text-indigo hover:bg-soft-blue"
                }`}
            >
              <span>EMI Scheduler</span>
              <span
                className={`num text-xs font-medium px-2 py-0.5 rounded-md ${activeView === "scheduler"
                    ? "bg-white/20 text-white"
                    : "bg-surface-alt text-ink-muted"
                  }`}
              >
                {filteredSchedule.length}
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
              onRestoreEMI={restoreEMI}
              onStatusChange={handleStatusChange}
              onResetFilters={resetAllFilters}
              onGenerate={generateSchedule}
            />
          </div>
        ) : (
          <>
            <OutstandingHistory
              history={outstandingHistory}
              manualStatuses={manualStatuses}
              statementRef={statementRef}
              onRecordPayment={handleRecordPayment}
              onUpdateEMI={handleUpdateOutstandingEMI}
            />
            {outstandingHistory.rows.length > 0 && (
              <PrintFinancialSummary
                rows={outstandingHistory.rows}
                summary={activeStatementSummary}
                showOnScreen
              />
            )}
          </>
        )}

        {/* Revised EMI Details (replaces Statement Overview; toggleable, excluded from print when disabled) */}
        <RevisedEmiDetails
          enabled={revisedEmiEnabled}
          onToggle={() => setRevisedEmiEnabled((prev) => !prev)}
          totalOutstandingBalance={activeClosingTotalOS}
          roiRate={applicableRoiRate}
          roiLabel={applicableRoiLabel}
          loanDetailsRoiLabel={rateSummary.label}
          instalments={revisedInstalments}
          setInstalments={setRevisedInstalments}
          effectiveMonth={revisedEffectiveMonth}
          setEffectiveMonth={setRevisedEffectiveMonth}
          paidOn={revisedPaidOn}
          setPaidOn={setRevisedPaidOn}
        />
      </main>

      <footer className="print-hidden mt-10 border-t border-line bg-surface/80">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Loan Outstanding Statement · Precision Reducing-Balance EMI Servicing</span>
          <span className="num">Currency: INR (₹) · Monthly Compounding</span>
        </div>
      </footer>

      {printDialog && (
        <CustomerDetailsPrintModal
          activeView={activeView}
          confirmLabel={
            printDialog === "print"
              ? "Print Statement"
              : `Download ${printDialog === "xlsx" ? "Excel" : printDialog.toUpperCase()}`
          }
          onCancel={() => setPrintDialog(null)}
          onConfirmPrint={handleConfirmPrint}
        />
      )}

      {showSecuritySettings && (
        <SecuritySettingsModal
          user={user}
          onClose={() => setShowSecuritySettings(false)}
          onLogout={onLogout}
          onRequireReauth={(msg) => {
            setShowSecuritySettings(false);
            onRequireReauth(msg);
          }}
          onUserUpdated={onUserUpdated}
        />
      )}
    </div>
  );
}
