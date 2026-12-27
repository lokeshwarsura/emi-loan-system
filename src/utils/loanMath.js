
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

// Same day each month, clamped so a 29th–31st start never spills into the next one
const addMonthsClamped = (start, months) => {
  const date = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(start.getDate(), lastDay));
  return date;
};

const scheduleMonthLabel = (date) =>
  date.toLocaleString("default", { month: "short", year: "2-digit" });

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
    const monthDate = addMonthsClamped(start, i);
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
      month: scheduleMonthLabel(monthDate),
      openingBalance: Math.round(balance),
      emi: currentEMI,
      // Never collect more principal than is owed; the rest is refundable
      principal: Math.min(principal, balance),
      excess: Math.max(0, principal - balance),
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

  // Once the tenure has ended, keep listing months until the loan is cleared
  const tenureRows = effectiveSchedule.filter((row) => !row.extended);
  const tenureEndYM = tenureRows[tenureRows.length - 1]?.emiDate?.slice(0, 7) || "";
  const lastYM = effectiveSchedule[effectiveSchedule.length - 1]?.emiDate?.slice(0, 7) || "";
  const endYM = tenureEndYM <= currentYM && lastYM > currentYM ? lastYM : currentYM;

  const rows = [];
  let runningBalance = Number(loanAmount) || 0;
  let runningDue = 0;
  let prevRate = null;

  let y = startYear;
  let m = startMonthIdx;
  let guard = 0;

  while (guard < 1200) {
    const ym = toYearMonth(y, m);
    if (ym > endYM) break;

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
        excess: existingRow.status === "Paid" ? Number(existingRow.excess) || 0 : 0,
        interest: existingRow.interest,
        carryForwardDue: Number(existingRow.carryForwardDue) || 0,
        interestDue: existingRow.interestDue,
        closingBalance: existingRow.balance,
        totalOS: existingRow.totalOS,
        status: existingRow.status,
        source: "schedule",
        extended: Boolean(existingRow.extended),
        isCurrentMonth,
      });

      runningBalance = Number(existingRow.balance) || 0;
      // Arrears shown on a Paid month are settled, so they don't carry further
      runningDue =
        existingRow.status === "Paid" ? 0 : Number(existingRow.interestDue) || 0;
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

      const available =
        effectiveEMI > interest
          ? effectiveEMI - interest
          : 0;

      // Never collect more principal than is owed; the rest is refundable
      row.principal = Math.min(available, previousBalance);
      row.excess = available - row.principal;

      row.balance = Math.max(
        0,
        previousBalance - row.principal
      );

      previousDue = 0;
    } else {
      row.carryForwardDue = previousDue;
      row.interestDue = previousDue + interest;
      row.principal = 0;
      row.excess = 0;
      row.balance = previousBalance;
      previousDue = row.interestDue;
    }

    row.totalOS = row.balance + row.interestDue;
    previousBalance = row.balance;

    return row;
  });
};

// EXTEND PAST THE TENURE until the loan is cleared. Extra months pay the latest
// EMI, the last one only what is still owed. Rows the user has edited keep their
// amount and status.
const MAX_EXTENSION_MONTHS = 600;

export const extendSchedule = (
  rows,
  {
    startMonth,
    loanAmount,
    interestRate,
    fallbackEMI,
    statuses = {},
    autoPeriodicRate = false,
    resolveRate = null,
  }
) => {
  const base = rows.filter((row) => !row.extended);
  if (base.length === 0) return base;

  const previous = rows.filter((row) => row.extended);
  const start = parseLocalDate(startMonth);
  let result = base;

  for (let k = 0; k < MAX_EXTENSION_MONTHS; k++) {
    const last = result[result.length - 1];
    const balance = Number(last.balance) || 0;
    // A Paid month has already settled the arrears it shows
    const arrears = last.status === "Paid" ? 0 : Number(last.interestDue) || 0;
    if (balance + arrears <= 0) break;

    const monthDate = addMonthsClamped(start, base.length + k);
    const emiDate = toISODateKey(monthDate);
    const rate =
      typeof resolveRate === "function"
        ? Number(resolveRate(emiDate, last.interestRate))
        : autoPeriodicRate
          ? getApplicableRate(emiDate, last.interestRate)
          : Number(interestRate);
    const interest = Math.round((balance * rate) / 12 / 100);

    const latestEMI =
      [...result].reverse().find((row) => Number(row.emi) > 0)?.emi ?? fallbackEMI;
    const prior = previous[k];
    // An EMI that doesn't cover the interest would never clear the loan
    if (!prior && !(latestEMI > interest)) break;

    const autoEMI = Math.min(latestEMI, balance + arrears + interest);
    const row = {
      id: base.length + k + 1,
      extended: true,
      emiDate,
      month: scheduleMonthLabel(monthDate),
      interestRate: rate,
      emiSet: Boolean(prior?.emiSet),
      emi: prior?.emiSet ? prior.emi : autoEMI,
      scheduledEMI: autoEMI,
      status: prior?.status ?? statuses[emiDate.slice(0, 7)] ?? "Paid",
    };

    const recalculated = recalculateScheduleRows(
      [...result, row],
      loanAmount,
      interestRate,
      { autoPeriodicRate, resolveRate }
    );
    result = [...result, recalculated[recalculated.length - 1]];
  }

  return result;
};

// FILTER LOGIC (exact range + custom months intersection)
export const filterSchedule = (
  schedule,
  fromMonth,
  toMonth,
  selectedMonths
) => {
  // Range ends are looked up once, not once per row
  const fromIndex = schedule.findIndex((r) => r.month === fromMonth);
  const toIndex = schedule.findIndex((r) => r.month === toMonth);

  return schedule.filter((row, currentIndex) => {
    let rangeMatch = true;

    if (fromMonth && toMonth) {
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
      const label = String(row.month).toLowerCase();
      customMatch = selectedMonths.some(
        (month) => month.trim().toLowerCase() === label
      );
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
  // Parse YYYY-MM-DD as a local date (UTC parsing shows the previous day west of GMT)
  const date = parseLocalDate(dateStr);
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

export const formatExportMonthYear = (row) => {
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
  let totalRefund = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let noPaymentCount = 0;
  let closedCount = 0;

  for (const row of rows) {
    totalEMI += Number(row.emi) || 0;
    totalPrincipal += Number(getRowPrincipal(row)) || 0;
    totalInterest += Number(row.interest) || 0;
    totalRefund += Number(row.excess) || 0;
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
    totalRefund,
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

export const sortRowsChronologically = (rows) =>
  [...rows].sort((a, b) => {
    const ka = a.emiDate || a.ym || "";
    const kb = b.emiDate || b.ym || "";
    if (ka && kb && ka !== kb) return ka.localeCompare(kb);
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });
