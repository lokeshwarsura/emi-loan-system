import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { buildScheduleXLSXBytes } from "./exportXLSX";

/**
 * ============================================================
 * HISTORICAL PERIODIC INTEREST RATE SCHEDULE
 * ============================================================
 */

export const INTEREST_RATE_SCHEDULE = [
  {
    id: "period-1",
    from: "2006-04-01",
    to: "2018-06-30",
    fromLabel: "01-04-2006",
    toLabel: "30-06-2018",
    rate: 8.5,
  },
  {
    id: "period-2",
    from: "2018-07-01",
    to: "2021-06-30",
    fromLabel: "01-07-2018",
    toLabel: "30-06-2021",
    rate: 7.5,
  },
  {
    id: "period-3",
    from: "2021-07-01",
    to: "2024-12-31",
    fromLabel: "01-07-2021",
    toLabel: "31-12-2024",
    rate: 6.5,
  },
  {
    id: "period-4",
    from: "2025-01-01",
    to: null,
    fromLabel: "01-01-2025",
    toLabel: "Till Date",
    rate: 6.75,
  },
];

const parseLocalDate = (dateInput) => {
  if (typeof dateInput === "string") {
    const match = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
  }
  return dateInput instanceof Date ? new Date(dateInput) : new Date(dateInput);
};

const toISODateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const normalizeDateKey = (dateInput) => {
  if (!dateInput) return "";
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }
  const d = parseLocalDate(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return toISODateKey(d);
};

export const getRatePeriod = (dateInput) => {
  const key = normalizeDateKey(dateInput);
  if (!key) return null;
  return (
    INTEREST_RATE_SCHEDULE.find(
      (period) => key >= period.from && (period.to === null || key <= period.to)
    ) || null
  );
};

export const getApplicableRate = (dateInput, fallbackRate) => {
  const period = getRatePeriod(dateInput);
  return period ? period.rate : Number(fallbackRate);
};

export const formatRate = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0.00%";
  return `${num.toFixed(2)}%`;
};

/**
 * ============================================================
 * CORE MATHEMATICAL LOGICS — PRESERVED VERBATIM FROM App.jsx
 * ============================================================
 */

// EMI FORMULA
export const calculateEMI = (P, annualRate, N) => {
  const R = annualRate / 12 / 100;

  const emi =
    (P * R * Math.pow(1 + R, N)) /
    (Math.pow(1 + R, N) - 1);

  return Math.round(emi);
};

// GENERATE EMI SCHEDULE
export const buildSchedule = (
  loanAmount,
  interestRate,
  tenure,
  startMonth,
  options = {}
) => {
  const { autoPeriodicRate = false, resolveRate = null } = options;
  const usesDynamicRate = autoPeriodicRate || typeof resolveRate === "function";
  const getRateForDate = (dateKey, fallback) =>
    typeof resolveRate === "function"
      ? Number(resolveRate(dateKey, fallback))
      : autoPeriodicRate
        ? getApplicableRate(dateKey, fallback)
        : Number(fallback);

  let balance = Number(loanAmount);

  const start = parseLocalDate(startMonth);

  const firstRate = getRateForDate(toISODateKey(start), interestRate);

  const initialEMI = calculateEMI(balance, firstRate, tenure);

  let currentEMI = initialEMI;
  let prevRate = null;

  const data = [];

  for (let i = 0; i < tenure; i++) {
    const monthDate = new Date(start);
    monthDate.setMonth(start.getMonth() + i);
    const emiDate = toISODateKey(monthDate);

    const rowRate = getRateForDate(emiDate, interestRate);

    const rateChanged = prevRate !== null && rowRate !== prevRate;

    if (usesDynamicRate && (prevRate === null || rateChanged)) {
      const remainingTenure = tenure - i;
      currentEMI = calculateEMI(balance, rowRate, remainingTenure);
    }

    const interest = Math.round(
      (balance * rowRate) / 12 / 100
    );

    const principal = currentEMI - interest;

    const newBalance = Math.max(0, balance - principal);

    data.push({
      id: i + 1,
      emiDate,
      interestRate: rowRate,
      prevInterestRate: prevRate,
      rateChanged,
      scheduledEMI: currentEMI,
      month: monthDate.toLocaleString("default", {
        month: "short",
        year: "2-digit",
      }),
      openingBalance: Math.round(balance),
      emi: currentEMI,
      principal,
      interest,
      carryForwardDue: 0,
      interestDue: 0,
      balance: Math.round(newBalance),
      totalOS: Math.round(newBalance),
      status: "Paid",
    });

    prevRate = rowRate;
    balance = newBalance;
  }

  return { emi: initialEMI, schedule: data };
};

// MONTH-WISE OUTSTANDING HISTORY (reuses existing schedule; never duplicates)
const toYearMonth = (year, monthZeroIndexed) =>
  `${year}-${String(monthZeroIndexed + 1).padStart(2, "0")}`;

const formatFullMonthYear = (year, monthZeroIndexed) =>
  new Date(year, monthZeroIndexed, 1).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

const formatShortMonthYear = (year, monthZeroIndexed) =>
  new Date(year, monthZeroIndexed, 1).toLocaleString("en-IN", {
    month: "short",
    year: "2-digit",
  });

export const buildOutstandingHistory = (
  schedule,
  {
    startMonth,
    loanAmount,
    fallbackRate,
    resolveRate = null,
    autoPeriodicRate = false,
    recordedPayments = undefined,
    emiOverrides = {},
    referenceDate = new Date(),
  } = {}
) => {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth();
  const currentYM = toYearMonth(currentYear, currentMonth);
  const currentLabel = formatFullMonthYear(currentYear, currentMonth);

  // Modification 1: Month-wise Outstanding History starts strictly from EMI Start Date
  const effectiveStartInput = startMonth;
  if (!effectiveStartInput) {
    return {
      rows: [],
      startYM: null,
      currentYM,
      startLabel: null,
      currentLabel,
      currentMonthRow: null,
      isFutureLoan: false,
    };
  }

  const startDate = parseLocalDate(effectiveStartInput);
  if (Number.isNaN(startDate.getTime())) {
    return {
      rows: [],
      startYM: null,
      currentYM,
      startLabel: null,
      currentLabel,
      currentMonthRow: null,
      isFutureLoan: false,
    };
  }

  const startYear = startDate.getFullYear();
  const startMonthIdx = startDate.getMonth();
  const startYM = toYearMonth(startYear, startMonthIdx);
  const startLabel = formatFullMonthYear(startYear, startMonthIdx);

  if (startYM > currentYM) {
    return {
      rows: [],
      startYM,
      currentYM,
      startLabel,
      currentLabel,
      currentMonthRow: null,
      isFutureLoan: true,
    };
  }

  // When recordedPayments is supplied, evaluate actual balances using the
  // existing recalculateScheduleRows engine without assuming scheduled EMIs are paid.
  const hasExplicitRecords = recordedPayments !== undefined && recordedPayments !== null;
  const effectiveSchedule = hasExplicitRecords
    ? recalculateScheduleRows(
      schedule.map((row) => {
        const ym = row.emiDate && row.emiDate.length >= 7 ? row.emiDate.slice(0, 7) : "";
        const recorded =
          ym && Object.prototype.hasOwnProperty.call(recordedPayments, ym)
            ? recordedPayments[ym]
            : null;
        return {
          ...row,
          status: recorded === "Paid" ? "Paid" : recorded || "Unpaid",
        };
      }),
      loanAmount,
      fallbackRate,
      { autoPeriodicRate, resolveRate }
    )
    : schedule;

  // Index schedule rows by YYYY-MM (reuses generated schedule directly)
  const scheduleByYM = new Map();
  for (const row of effectiveSchedule) {
    if (row.emiDate && row.emiDate.length >= 7) {
      scheduleByYM.set(row.emiDate.slice(0, 7), row);
    }
  }

  const getRate = (dateKey, fallback) =>
    typeof resolveRate === "function"
      ? Number(resolveRate(dateKey, fallback))
      : autoPeriodicRate
        ? getApplicableRate(dateKey, fallback)
        : Number(fallback);

  const rows = [];
  let runningBalance = Number(loanAmount) || 0;
  let runningDue = 0;
  let prevRate = null;

  let y = startYear;
  let m = startMonthIdx;
  let guard = 0;

  while (guard < 1200) {
    const ym = toYearMonth(y, m);
    if (ym > currentYM) break;

    const fullLabel = formatFullMonthYear(y, m);
    const shortLabel = formatShortMonthYear(y, m);
    const emiDate = `${ym}-01`;
    const isCurrentMonth = ym === currentYM;
    const existingRow = scheduleByYM.get(ym);

    if (existingRow) {
      const actualPrincipalPaid =
        existingRow.status === "Paid" ? Number(existingRow.principal) || 0 : 0;
      const scheduledEMI = existingRow.scheduledEMI;
      const isModifiedEMI =
        scheduledEMI !== undefined &&
        Number(existingRow.emi) !== Number(scheduledEMI);

      rows.push({
        ym,
        emiDate: existingRow.emiDate || emiDate,
        monthLabel: fullLabel,
        shortLabel,
        openingBalance: existingRow.openingBalance,
        interestRate: existingRow.interestRate,
        prevInterestRate: prevRate,
        rateChanged: prevRate !== null && existingRow.interestRate !== prevRate,
        emi: existingRow.emi,
        scheduledEMI,
        isModifiedEMI,
        actualPrincipalPaid,
        interest: existingRow.interest,
        carryForwardDue: Number(existingRow.carryForwardDue) || 0,
        interestDue: existingRow.interestDue,
        closingBalance: existingRow.balance,
        totalOS: existingRow.totalOS,
        status: existingRow.status,
        source: "schedule",
        isCurrentMonth,
      });

      runningBalance = Number(existingRow.balance) || 0;
      runningDue = Number(existingRow.interestDue) || 0;
      prevRate = existingRow.interestRate;
    } else {
      const rowRate = getRate(emiDate, fallbackRate);
      const isClosed = runningBalance <= 0;
      const interest = isClosed
        ? 0
        : Math.round((runningBalance * rowRate) / 12 / 100);
      const closingBalance = runningBalance;
      const nextDue = isClosed ? runningDue : runningDue + interest;
      const hasOverrideEMI =
        !isClosed &&
        emiOverrides &&
        Object.prototype.hasOwnProperty.call(emiOverrides, ym);
      const overrideEMI = hasOverrideEMI ? Number(emiOverrides[ym]) : 0;

      rows.push({
        ym,
        emiDate,
        monthLabel: fullLabel,
        shortLabel,
        openingBalance: runningBalance,
        interestRate: rowRate,
        prevInterestRate: prevRate,
        rateChanged: prevRate !== null && rowRate !== prevRate,
        emi: overrideEMI,
        scheduledEMI: 0,
        isModifiedEMI: hasOverrideEMI,
        actualPrincipalPaid: 0,
        interest,
        carryForwardDue: runningDue,
        interestDue: nextDue,
        closingBalance,
        totalOS: closingBalance + nextDue,
        status: isClosed ? "Closed" : "No Payment",
        source: isClosed ? "closed" : "unrecorded",
        isCurrentMonth,
      });

      runningDue = nextDue;
      prevRate = rowRate;
    }

    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    guard += 1;
  }

  const currentMonthRow = rows.find((r) => r.isCurrentMonth) || null;

  return {
    rows,
    startYM,
    currentYM,
    startLabel,
    currentLabel,
    currentMonthRow,
    isFutureLoan: false,
  };
};

// RECALCULATE SCHEDULE (exact sequential carry-forward algorithm)
export const recalculateScheduleRows = (
  updated,
  loanAmount,
  interestRate,
  options = {}
) => {
  const { autoPeriodicRate = false, resolveRate = null } = options;
  let previousDue = 0;
  let previousBalance = Number(loanAmount);
  let prevRate = null;

  return updated.map((originalRow) => {
    const row = { ...originalRow };
    const fallbackRate =
      row.interestRate !== undefined ? row.interestRate : interestRate;

    const rowRate =
      typeof resolveRate === "function"
        ? Number(resolveRate(row.emiDate, fallbackRate))
        : autoPeriodicRate
          ? getApplicableRate(row.emiDate, fallbackRate)
          : Number(interestRate);

    row.interestRate = rowRate;
    row.prevInterestRate = prevRate;
    row.rateChanged = prevRate !== null && rowRate !== prevRate;
    prevRate = rowRate;

    row.openingBalance = previousBalance;

    const interest = Math.round(
      (previousBalance * rowRate) / 12 / 100
    );

    row.interest = interest;

    if (row.status === "Paid") {
      row.carryForwardDue = previousDue;
      row.interestDue = previousDue;

      const effectiveEMI = row.emi - previousDue;

      row.principal =
        effectiveEMI > interest
          ? effectiveEMI - interest
          : 0;

      row.balance = Math.max(
        0,
        previousBalance - row.principal
      );

      previousDue = 0;
    } else {
      row.carryForwardDue = previousDue;
      row.interestDue = previousDue + interest;
      row.principal = 0;
      row.balance = previousBalance;
      previousDue = row.interestDue;
    }

    row.totalOS = row.balance + row.interestDue;
    previousBalance = row.balance;

    return row;
  });
};

// FILTER LOGIC (exact range + custom months intersection)
export const filterSchedule = (
  schedule,
  fromMonth,
  toMonth,
  selectedMonths
) => {
  return schedule.filter((row) => {
    let rangeMatch = true;

    if (fromMonth && toMonth) {
      const currentIndex = schedule.indexOf(row);
      const fromIndex = schedule.findIndex(
        (r) => r.month === fromMonth
      );
      const toIndex = schedule.findIndex(
        (r) => r.month === toMonth
      );

      rangeMatch =
        currentIndex >= fromIndex &&
        currentIndex <= toIndex;
    }

    let customMatch = true;

    if (
      selectedMonths.some(
        (month) => month.trim() !== ""
      )
    ) {
      customMatch = selectedMonths.includes(row.month);
    }

    return rangeMatch && customMatch;
  });
};

/**
 * ============================================================
 * DISPLAY FORMATTING HELPERS (presentation-only; never alter state)
 * ============================================================
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

export const formatNumberIN = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return inrFormatter.format(num);
};

export const formatINR = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "₹0";
  const sign = num < 0 ? "-" : "";
  return `${sign}₹${inrFormatter.format(Math.abs(num))}`;
};

export const formatCompactINR = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "₹0";
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(abs >= 1000000 ? 1 : 2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}K`;
  return `${sign}₹${abs}`;
};

export const formatDateReadable = (dateStr) => {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

/**
 * ============================================================
 * EXPORT HELPERS (Bank-grade CSV & PDF; read-only over engine output)
 * ============================================================
 */

const CATEGORY_CODES = {
  HOUSE: "HL",
  EDUCATION: "EL",
  DAUGHTER_MARRIAGE: "DM",
  PERSONAL: "PL",
};

const pad2 = (n) => String(n).padStart(2, "0");

export const buildStatementReference = ({
  loanCategory = "HOUSE",
  startMonth = "",
  tenure = 0,
  viewType = "scheduler",
} = {}) => {
  const catCode = CATEGORY_CODES[loanCategory] || "LN";
  const viewCode = viewType === "outstanding" ? "OS" : "ES";
  const key = normalizeDateKey(startMonth);
  const ymPart = key ? key.slice(0, 7).replace("-", "") : "000000";
  const tenurePart = String(Number(tenure) || 0).padStart(3, "0");
  return `ML-${catCode}-${viewCode}-${ymPart}-${tenurePart}`;
};

export const formatExportTimestamp = (date = new Date()) => {
  const day = pad2(date.getDate());
  const month = date.toLocaleString("en-IN", { month: "short" });
  const year = date.getFullYear();
  const hrs = pad2(date.getHours());
  const mins = pad2(date.getMinutes());
  return `${day} ${month} ${year}, ${hrs}:${mins}`;
};

const formatExportMonthYear = (row) => {
  if (row.monthLabel) return row.monthLabel;
  if (row.emiDate) {
    const d = parseLocalDate(row.emiDate);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString("en-IN", { month: "long", year: "numeric" });
    }
  }
  return row.month || "";
};

const getRowPrincipal = (row) =>
  row.principal !== undefined ? Number(row.principal) : Number(row.actualPrincipalPaid);

const getRowBalance = (row) =>
  row.balance !== undefined ? Number(row.balance) : Number(row.closingBalance);

const getReportingYear = (rows, fallbackYear = new Date().getFullYear()) => {
  if (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last.emiDate && /^\d{4}/.test(last.emiDate)) {
      return last.emiDate.slice(0, 4);
    }
    if (last.ym && /^\d{4}/.test(last.ym)) {
      return last.ym.slice(0, 4);
    }
  }
  return String(fallbackYear);
};

export const buildExportFilename = ({
  categoryLabel = "Loan",
  viewType = "scheduler",
  rows = [],
  extension = "csv",
} = {}) => {
  const safeCategory = String(categoryLabel)
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "Loan";
  const viewSlug =
    viewType === "outstanding" ? "Outstanding_Statement" : "EMI_Schedule";
  const year = getReportingYear(rows);
  return `Loan_Outstanding_Statement_${safeCategory}_${viewSlug}_${year}.${extension}`;
};

export const computeStatementSummary = (rows = []) => {
  let totalEMI = 0;
  let totalPrincipal = 0;
  let totalInterest = 0;
  let totalInterestPaid = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let noPaymentCount = 0;
  let closedCount = 0;

  for (const row of rows) {
    totalEMI += Number(row.emi) || 0;
    totalPrincipal += Number(getRowPrincipal(row)) || 0;
    totalInterest += Number(row.interest) || 0;
    if (row.status === "Paid") {
      paidCount += 1;
      // Includes brought-forward arrears settled out of this Paid installment
      totalInterestPaid +=
        (Number(row.interest) || 0) + (Number(row.carryForwardDue) || 0);
    } else if (row.status === "Pending") pendingCount += 1;
    else if (row.status === "Overdue") overdueCount += 1;
    else if (row.status === "No Payment") noPaymentCount += 1;
    else if (row.status === "Closed") closedCount += 1;
  }

  const lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
  const closingBalance = lastRow ? Number(getRowBalance(lastRow)) || 0 : 0;
  // Closing interest due avoids double-counting carried-forward arrears across months
  const closingInterestDue = lastRow ? Number(lastRow.interestDue) || 0 : 0;
  const closingTotalOS = lastRow
    ? Number(lastRow.totalOS) || 0
    : closingBalance + closingInterestDue;

  return {
    rowCount: rows.length,
    totalEMI,
    totalPrincipal,
    totalInterest,
    totalInterestPaid,
    closingBalance,
    closingInterestDue,
    closingTotalOS,
    paidCount,
    pendingCount,
    overdueCount,
    noPaymentCount,
    closedCount,
  };
};

// RFC 4180 CSV cell escaping (preserves numbers, negatives, decimals, special chars)
const escapeCSVCell = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const toCleanNumber = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const sortRowsChronologically = (rows) =>
  [...rows].sort((a, b) => {
    const ka = a.emiDate || a.ym || "";
    const kb = b.emiDate || b.ym || "";
    if (ka && kb && ka !== kb) return ka.localeCompare(kb);
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });

export const exportScheduleCSV = (rowsInput, metadataOrFileName = "loan_schedule.csv") => {
  const meta =
    typeof metadataOrFileName === "string"
      ? { fileName: metadataOrFileName }
      : metadataOrFileName || {};

  const rows = sortRowsChronologically(rowsInput || []);
  const viewType = meta.viewType || "scheduler";
  const statementLabel =
    viewType === "outstanding" ? "Outstanding Statement" : "EMI Schedule";
  const summary = computeStatementSummary(rows);
  const generatedAt = formatExportTimestamp(new Date());
  const fileName =
    meta.fileName ||
    buildExportFilename({
      categoryLabel: meta.categoryLabel || "Loan",
      viewType,
      rows,
      extension: "csv",
    });

  const headers = [
    "Serial Number",
    "Month & Year",
    "ROI (%)",
    "Opening Balance (₹)",
    "EMI Amount (₹)",
    "Principal Paid (₹)",
    "Interest (₹)",
    "Interest Due (₹)",
    "Balance (₹)",
    "Total O/S (₹)",
    "Payment Status",
  ];

  const lines = [headers.map(escapeCSVCell).join(",")];

  rows.forEach((row, index) => {
    const roiVal =
      row.interestRate !== undefined && Number.isFinite(Number(row.interestRate))
        ? Number(row.interestRate).toFixed(2)
        : "";
    lines.push(
      [
        index + 1,
        formatExportMonthYear(row),
        roiVal,
        toCleanNumber(row.openingBalance),
        toCleanNumber(row.emi),
        toCleanNumber(getRowPrincipal(row)),
        toCleanNumber(row.interest),
        toCleanNumber(row.interestDue),
        toCleanNumber(getRowBalance(row)),
        toCleanNumber(row.totalOS),
        row.status || "",
      ]
        .map(escapeCSVCell)
        .join(",")
    );
  });

  // Cleanly separated report summary below two blank lines so Row 1 stays AutoFilter/Sort-ready
  lines.push("");
  lines.push("");
  lines.push(
    [
      escapeCSVCell("LOAN REPORT SUMMARY"),
      escapeCSVCell("VALUE"),
      escapeCSVCell("UNIT / TYPE"),
    ].join(",")
  );

  const refId =
    meta.statementRef ||
    buildStatementReference({
      loanCategory: meta.loanCategory,
      startMonth: meta.startMonth,
      tenure: meta.tenure,
      viewType,
    });

  const loanInfoSection = [
    ["Application Name", "Loan Outstanding Statement", "Metadata"],
    ["Statement Type", statementLabel, "Metadata"],
    ["Statement Reference", refId, "Reference"],
    ["Generated On", generatedAt, "Timestamp"],
    ["Loan Category", meta.categoryLabel || "N/A", "Classification"],
    ["Loan Subcategory", meta.subcategoryLabel || "N/A", "Classification"],
    [
      "Case Classification",
      meta.caseType === "penal" ? "Penal Case (11.00% flat)" : "Normal Case",
      "Policy",
    ],
    ["Sanctioned Loan Amount (₹)", toCleanNumber(meta.loanAmount), "INR"],
    [
      "Application Date",
      meta.applicationDate ? formatDateReadable(meta.applicationDate) : "N/A",
      "Date",
    ],
    [
      "Loan Sanctioned Date",
      meta.loanStartDate ? formatDateReadable(meta.loanStartDate) : "N/A",
      "Date",
    ],
    [
      "EMI Start Date",
      meta.startMonth ? formatDateReadable(meta.startMonth) : "N/A",
      "Date",
    ],
    ["Tenure", toCleanNumber(meta.tenure), "Months"],
    [
      "Applicable Interest Rate",
      meta.rateSummaryLabel ||
        (meta.interestRate !== undefined ? formatRate(meta.interestRate) : "N/A"),
      "% p.a.",
    ],
    ["Base Monthly EMI (₹)", toCleanNumber(meta.originalEMI), "INR"],
  ];

  const financialSection = [
    ["Total Principal Paid (₹)", summary.totalPrincipal, "INR"],
    ["Total Interest (₹)", summary.totalInterest, "INR"],
    ["Current Balance (₹)", summary.closingBalance, "INR"],
    ["Total Interest Due (₹)", summary.closingInterestDue, "INR"],
    ["Total Outstanding (₹)", summary.closingTotalOS, "INR"],
  ];

  const statusSection = [
    ["Paid Installments", summary.paidCount, "Count"],
    ["Pending Installments", summary.pendingCount, "Count"],
    ["Overdue Installments", summary.overdueCount, "Count"],
    ["No Payment Installments", summary.noPaymentCount, "Count"],
  ];

  if (summary.closedCount > 0) {
    statusSection.push(["Closed Months", summary.closedCount, "Count"]);
  }

  loanInfoSection.forEach((row) => {
    lines.push(row.map(escapeCSVCell).join(","));
  });
  lines.push("");
  lines.push(
    [escapeCSVCell("FINANCIAL SUMMARY"), escapeCSVCell("VALUE"), escapeCSVCell("UNIT / TYPE")].join(",")
  );
  financialSection.forEach((row) => {
    lines.push(row.map(escapeCSVCell).join(","));
  });
  lines.push("");
  lines.push(
    [escapeCSVCell("PAYMENT STATUS BREAKDOWN"), escapeCSVCell("COUNT"), escapeCSVCell("UNIT / TYPE")].join(",")
  );
  statusSection.forEach((row) => {
    lines.push(row.map(escapeCSVCell).join(","));
  });

  // UTF-8 BOM ensures clean ₹ symbol decoding in Microsoft Excel & Google Sheets
  const csvContent = "\uFEFF" + lines.join("\r\n");

  const blob = new Blob([csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportScheduleXLSX = (rowsInput, metadata = {}) => {
  const rows = sortRowsChronologically(rowsInput || []);
  const viewType = metadata.viewType || "scheduler";
  const isOutstandingView = viewType === "outstanding";
  const statementLabel = isOutstandingView
    ? "Outstanding Statement"
    : "EMI Schedule";
  const docTitle = isOutstandingView
    ? "Outstanding Balance Statement"
    : "Loan Account Statement";
  const summary = computeStatementSummary(rows);
  const generatedAt = formatExportTimestamp(new Date());
  const refId =
    metadata.statementRef ||
    buildStatementReference({
      loanCategory: metadata.loanCategory,
      startMonth: metadata.startMonth,
      tenure: metadata.tenure,
      viewType,
    });
  const fileName =
    metadata.fileName ||
    buildExportFilename({
      categoryLabel: metadata.categoryLabel || "Loan",
      viewType,
      rows,
      extension: "xlsx",
    });

  const xlsxBytes = buildScheduleXLSXBytes(rows, metadata, {
    summary,
    refId,
    generatedAt,
    statementLabel,
    docTitle,
    formatDateReadable,
    formatRate,
    formatExportMonthYear,
    getRowPrincipal,
    getRowBalance,
  });

  const blob = new Blob([xlsxBytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportSchedulePDF = ({
  filteredSchedule,
  viewType = "scheduler",
  loanAmount,
  interestRate,
  tenure,
  startMonth,
  originalEMI,
  autoPeriodicRate = false,
  rateSummaryLabel,
  loanCategory = "HOUSE",
  categoryLabel = "House Loan",
  subcategoryLabel = null,
  classificationLabel,
  caseType = "normal",
  applicationDate,
  loanStartDate,
  policyBadgeLabel,
  statementRef,
}) => {
  const rows = sortRowsChronologically(filteredSchedule || []);
  const summary = computeStatementSummary(rows);
  const isOutstandingView = viewType === "outstanding";
  const docTitle = isOutstandingView
    ? "Outstanding Balance Statement"
    : "Loan Account Statement";
  const refId =
    statementRef ||
    buildStatementReference({ loanCategory, startMonth, tenure, viewType });
  const generatedTimestamp = formatExportTimestamp(new Date());
  const fileName = buildExportFilename({
    categoryLabel,
    viewType,
    rows,
    extension: "pdf",
  });

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const fmtNum = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return "0";
    const sign = num < 0 ? "-" : "";
    return `${sign}${inrFormatter.format(Math.abs(num))}`;
  };

  // --- Institutional White & Soft-Blue Header ---
  // Clean geometric vector monogram
  doc.setFillColor(38, 56, 75); // #26384B
  doc.roundedRect(marginX, 10, 10.5, 10.5, 2, 2, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.65);
  doc.line(marginX + 2.3, 17.5, marginX + 4.3, 15.2);
  doc.line(marginX + 4.3, 15.2, marginX + 6.0, 16.4);
  doc.line(marginX + 6.0, 16.4, marginX + 8.3, 12.9);
  doc.setFillColor(143, 184, 218); // #8FB8DA
  doc.circle(marginX + 8.3, 12.9, 0.85, "F");

  doc.setTextColor(38, 56, 75);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Loan Outstanding Statement", marginX + 13.5, 14.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(113, 128, 150);
  doc.text(
    `${docTitle}${caseType === "penal" ? "  ·  Penal Case (11.00% flat)" : ""}`,
    marginX + 13.5,
    19.2
  );

  // Right-aligned reference & timestamp metadata
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(38, 56, 75);
  doc.text(`Ref: ${refId}`, pageWidth - marginX, 14.2, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(113, 128, 150);
  doc.text(`Generated: ${generatedTimestamp}`, pageWidth - marginX, 18.8, { align: "right" });

  // Soft-blue architectural divider rule
  doc.setDrawColor(143, 184, 218);
  doc.setLineWidth(0.7);
  doc.line(marginX, 22.5, pageWidth - marginX, 22.5);

  // --- Structured Loan Summary Box (2 rows × 5 columns) ---
  const boxY = 25.5;
  const boxH = 23;
  doc.setFillColor(248, 250, 252); // #F8FAFC
  doc.roundedRect(marginX, boxY, contentWidth, boxH, 1.5, 1.5, "F");
  doc.setDrawColor(230, 236, 242); // #E6ECF2
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, boxY, contentWidth, boxH, 1.5, 1.5, "S");
  doc.line(marginX, boxY + boxH / 2, pageWidth - marginX, boxY + boxH / 2);

  const roiLabel =
    caseType === "penal"
      ? "11.00% (Penal flat)"
      : rateSummaryLabel ||
        (autoPeriodicRate && policyBadgeLabel
          ? `${formatRate(interestRate)} (${policyBadgeLabel})`
          : formatRate(interestRate));

  const summaryGrid = [
    [
      ["Loan category", categoryLabel || classificationLabel || "—"],
      ["Subcategory", subcategoryLabel || "N/A"],
      ["Classification", caseType === "penal" ? "Penal Case" : "Normal Case"],
      ["Sanctioned amount", `INR ${fmtNum(loanAmount)}`],
      ["Applicable ROI", roiLabel],
    ],
    [
      ["Application date", applicationDate ? formatDateReadable(applicationDate) : "—"],
      ["Loan sanctioned date", loanStartDate ? formatDateReadable(loanStartDate) : "—"],
      ["EMI start date", startMonth ? formatDateReadable(startMonth) : "—"],
      ["Base monthly EMI", `INR ${fmtNum(originalEMI)}`],
      ["Total O/S", `INR ${fmtNum(summary.closingTotalOS)}`],
    ],
  ];

  const colW = contentWidth / 5;
  summaryGrid.forEach((gridRow, rIdx) => {
    const rowTop = boxY + rIdx * (boxH / 2);
    gridRow.forEach(([label, val], cIdx) => {
      const cellX = marginX + cIdx * colW;
      if (cIdx > 0) {
        doc.setDrawColor(230, 236, 242);
        doc.line(cellX, rowTop + 2, cellX, rowTop + boxH / 2 - 2);
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(113, 128, 150);
      doc.text(label, cellX + 3.5, rowTop + 4.3);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.4);
      if (rIdx === 1 && cIdx === 4 && summary.closingInterestDue > 0) {
        doc.setTextColor(158, 44, 50);
      } else if (rIdx === 0 && cIdx === 2 && caseType === "penal") {
        doc.setTextColor(158, 44, 50);
      } else {
        doc.setTextColor(38, 56, 75);
      }
      doc.text(String(val), cellX + 3.5, rowTop + 9.2);
    });
  });

  // Note currency clearly
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(113, 128, 150);
  doc.text(
    `All monetary amounts are expressed in Indian Rupees (INR). Showing ${rows.length} chronological ${
      rows.length === 1 ? "record" : "records"
    }.`,
    marginX,
    52.8
  );

  // --- Multi-Page Statement Table (repeats headers cleanly) ---
  autoTable(doc, {
    startY: 55.2,
    margin: { left: marginX, right: marginX, top: 14, bottom: 16 },
    showHead: "everyPage",
    rowPageBreak: "avoid",
    head: [[
      "Sl. No.",
      "Month & Year",
      "ROI (%)",
      "Opening Balance",
      "EMI",
      "Principal",
      "Interest",
      "Interest Due",
      "Balance",
      "Total O/S",
      "Status",
    ]],
    body: rows.map((row, index) => [
      index + 1,
      formatExportMonthYear(row),
      row.interestRate !== undefined ? Number(row.interestRate).toFixed(2) : Number(interestRate).toFixed(2),
      fmtNum(row.openingBalance),
      fmtNum(row.emi),
      fmtNum(getRowPrincipal(row)),
      fmtNum(row.interest),
      fmtNum(row.interestDue),
      fmtNum(getRowBalance(row)),
      fmtNum(row.totalOS),
      row.status,
    ]),
    styles: {
      font: "helvetica",
      fontSize: 7.7,
      cellPadding: { top: 1.9, bottom: 1.9, left: 2.4, right: 2.4 },
      textColor: [38, 56, 75],
      lineColor: [230, 236, 242],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [234, 243, 252], // #EAF3FC
      textColor: [38, 56, 75],
      fontStyle: "bold",
      fontSize: 7.3,
      halign: "right",
      lineColor: [216, 233, 248],
      lineWidth: 0.3,
    },
    alternateRowStyles: {
      fillColor: [252, 253, 255],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 13 },
      1: { halign: "left", cellWidth: 34, fontStyle: "bold" },
      2: { halign: "right", cellWidth: 17 },
      3: { halign: "right", cellWidth: 29 },
      4: { halign: "right", cellWidth: 24 },
      5: { halign: "right", cellWidth: 25 },
      6: { halign: "right", cellWidth: 24 },
      7: { halign: "right", cellWidth: 25 },
      8: { halign: "right", cellWidth: 29 },
      9: { halign: "right", cellWidth: 29, fontStyle: "bold" },
      10: { halign: "center", cellWidth: 24 },
    },
    didParseCell(hookData) {
      if (hookData.section === "head") {
        if (hookData.column.index === 0 || hookData.column.index === 10) {
          hookData.cell.styles.halign = "center";
        } else if (hookData.column.index === 1) {
          hookData.cell.styles.halign = "left";
        }
      }
      if (hookData.section === "body") {
        const rowObj = rows[hookData.row.index];
        if (hookData.column.index === 2 && rowObj.rateChanged) {
          hookData.cell.styles.textColor = [38, 56, 75];
          hookData.cell.styles.fontStyle = "bold";
        }
        if (hookData.column.index === 7 && Number(rowObj.interestDue) > 0) {
          hookData.cell.styles.textColor = [158, 44, 50];
          hookData.cell.styles.fontStyle = "bold";
        }
        if (hookData.column.index === 9 && Number(rowObj.interestDue) > 0) {
          hookData.cell.styles.textColor = [158, 44, 50];
        }
        if (hookData.column.index === 10) {
          if (rowObj.status === "Overdue") {
            hookData.cell.styles.textColor = [158, 44, 50];
            hookData.cell.styles.fontStyle = "bold";
          } else if (rowObj.status === "Pending") {
            hookData.cell.styles.textColor = [148, 94, 14];
            hookData.cell.styles.fontStyle = "bold";
          } else if (rowObj.status === "No Payment" || rowObj.status === "Closed") {
            hookData.cell.styles.textColor = [96, 112, 128];
            hookData.cell.styles.fontStyle = "bold";
          } else {
            hookData.cell.styles.textColor = [28, 101, 66];
            hookData.cell.styles.fontStyle = "bold";
          }
        }
      }
    },
  });

  // --- End-of-Report Financial Summary Block ---
  const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 60;
  const blockH = 29;
  let sumY = finalY + 6;
  if (sumY + blockH > pageHeight - 16) {
    doc.addPage();
    sumY = 16;
  }

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, sumY, contentWidth, blockH, 1.5, 1.5, "F");
  doc.setDrawColor(216, 233, 248);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, sumY, contentWidth, blockH, 1.5, 1.5, "S");

  // Accent bar along left edge
  doc.setFillColor(143, 184, 218);
  doc.rect(marginX, sumY, 1.4, blockH, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(38, 56, 75);
  doc.text("FINANCIAL SUMMARY", marginX + 5, sumY + 5.8);

  const finCards = [
    ["Total principal repaid", `INR ${fmtNum(summary.totalPrincipal)}`],
    ["Total interest", `INR ${fmtNum(summary.totalInterest)}`],
    ["Total outstanding principal", `INR ${fmtNum(summary.closingBalance)}`],
    ["Total interest due", `INR ${fmtNum(summary.closingInterestDue)}`],
    ["Total O/S", `INR ${fmtNum(summary.closingTotalOS)}`],
  ];

  const finW = (contentWidth - 6) / finCards.length;
  finCards.forEach(([label, val], idx) => {
    const cx = marginX + 5 + idx * finW;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(113, 128, 150);
    doc.text(label, cx, sumY + 11.4);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(idx === 4 ? 10.2 : 9.2);
    if ((idx === 3 || idx === 4) && summary.closingInterestDue > 0) {
      doc.setTextColor(158, 44, 50);
    } else {
      doc.setTextColor(38, 56, 75);
    }
    doc.text(val, cx, sumY + 16.8);
  });

  doc.setDrawColor(230, 236, 242);
  doc.line(marginX + 5, sumY + 20.2, pageWidth - marginX - 4, sumY + 20.2);

  const statusLine = [
    `Paid: ${summary.paidCount}`,
    `Pending: ${summary.pendingCount}`,
    `Overdue: ${summary.overdueCount}`,
    `No Payment: ${summary.noPaymentCount}`,
    ...(summary.closedCount > 0 ? [`Closed: ${summary.closedCount}`] : []),
  ].join("    |    ");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  doc.setTextColor(74, 92, 111);
  doc.text(`Payment Status Summary:   ${statusLine}`, marginX + 5, sumY + 25.2);

  // --- Running Footer & Accurate Page Numbers Across EVERY Page ---
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(230, 236, 242);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 11.5, pageWidth - marginX, pageHeight - 11.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(113, 128, 150);
    doc.text(
      `Loan Outstanding Statement  ·  Ref ${refId}  ·  All amounts in INR`,
      marginX,
      pageHeight - 7
    );
    doc.text(`Generated: ${generatedTimestamp}`, pageWidth / 2, pageHeight - 7, {
      align: "center",
    });
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7, {
      align: "right",
    });
  }

  doc.save(fileName);
};
