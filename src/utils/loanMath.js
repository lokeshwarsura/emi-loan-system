import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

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
 * EXPORT HELPERS (CSV preserves exact numeric schema; PDF is styled)
 * ============================================================
 */

export const exportScheduleCSV = (filteredSchedule) => {
  const headers = [
    "Month",
    "ROI (%)",
    "Opening Balance",
    "EMI",
    "Principal",
    "Interest",
    "Interest Due",
    "Balance",
    "Total OS",
    "Status",
  ];

  const rows = filteredSchedule.map((row) => [
    row.month,
    row.interestRate !== undefined ? Number(row.interestRate).toFixed(2) : "",
    row.openingBalance,
    row.emi,
    row.principal,
    row.interest,
    row.interestDue,
    row.balance,
    row.totalOS,
    row.status,
  ]);

  let csvContent = headers.join(",") + "\n";

  rows.forEach((row) => {
    csvContent += row.join(",") + "\n";
  });

  const blob = new Blob([csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", "loan_schedule.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportSchedulePDF = ({
  filteredSchedule,
  loanAmount,
  interestRate,
  tenure,
  startMonth,
  originalEMI,
  totalOverdue,
  lastBalance,
  autoPeriodicRate = false,
  rateSummaryLabel,
  classificationLabel,
  caseType = "normal",
  applicationDate,
  loanStartDate,
  policyBadgeLabel,
}) => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const fmtNum = (n) => (Number.isFinite(Number(n)) ? inrFormatter.format(Number(n)) : "0");

  // Top institutional brand header band
  doc.setFillColor(14, 77, 69); // #0E4D45
  doc.rect(0, 0, pageWidth, 24, "F");

  // Brass accent rule
  doc.setFillColor(168, 113, 38); // #A87126
  doc.rect(0, 24, pageWidth, 1.2, "F");

  doc.setTextColor(255, 254, 251);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("MERIDIAN LEDGER", 14, 11.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(227, 240, 236);
  const subtitleParts = ["LOAN ACCOUNT STATEMENT"];
  if (classificationLabel) {
    subtitleParts.push(classificationLabel.toUpperCase());
  }
  if (caseType === "penal") {
    subtitleParts.push("PENAL CASE (11.00% FLAT)");
  }
  doc.text(subtitleParts.join("  |  "), 14, 18.2);

  const generatedAt = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  doc.setFontSize(8.2);
  doc.text(`Statement Date: ${generatedAt}  ·  Rows: ${filteredSchedule.length}`, pageWidth - 14, 11.5, { align: "right" });
  const dateMetaParts = [];
  if (applicationDate) dateMetaParts.push(`Applied: ${formatDateReadable(applicationDate)}`);
  if (loanStartDate) dateMetaParts.push(`Loan Start: ${formatDateReadable(loanStartDate)}`);
  doc.text(
    dateMetaParts.length > 0 ? dateMetaParts.join("  ·  ") : `Rows Shown: ${filteredSchedule.length}`,
    pageWidth - 14,
    18.2,
    { align: "right" }
  );

  // Summary KPI band
  const summaryY = 31;
  doc.setFillColor(245, 242, 236);
  doc.roundedRect(14, summaryY, pageWidth - 28, 19, 2, 2, "F");
  doc.setDrawColor(221, 216, 206);
  doc.roundedRect(14, summaryY, pageWidth - 28, 19, 2, 2, "S");

  const metrics = [
    ["SANCTIONED AMOUNT", `INR ${fmtNum(loanAmount)}`],
    ["BASE EMI", `INR ${fmtNum(originalEMI)}`],
    ["INTEREST DUE", `INR ${fmtNum(totalOverdue)}`],
    [
      caseType === "penal"
        ? "ROI (PENAL FLAT)"
        : policyBadgeLabel
        ? `ROI (${policyBadgeLabel.toUpperCase()})`
        : autoPeriodicRate
        ? "ROI (AUTO PERIODIC)"
        : "RATE (P.A.)",
      rateSummaryLabel || `${interestRate}%`,
    ],
    ["TENURE / EMI START", `${tenure}m · ${formatDateReadable(startMonth)}`],
    ["TOTAL OUTSTANDING", `INR ${fmtNum(lastBalance)}`],
  ];

  const colW = (pageWidth - 28) / metrics.length;
  metrics.forEach(([label, val], idx) => {
    const x = 14 + idx * colW + 4;
    if (idx > 0) {
      doc.setDrawColor(221, 216, 206);
      doc.line(14 + idx * colW, summaryY + 4, 14 + idx * colW, summaryY + 15);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(108, 116, 128);
    doc.text(label, x, summaryY + 6.8);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(idx === 4 ? 8.5 : 10);
    if (idx === 2 && totalOverdue > 0) {
      doc.setTextColor(164, 38, 57);
    } else if (idx === 5) {
      doc.setTextColor(14, 77, 69);
    } else {
      doc.setTextColor(18, 24, 32);
    }
    doc.text(val, x, summaryY + 14);
  });

  // Amortization Table
  autoTable(doc, {
    startY: 56,
    margin: { left: 14, right: 14, bottom: 16 },
    head: [[
      "Sl No",
      "Month",
      "ROI",
      "Opening (INR)",
      "EMI (INR)",
      "Principal (INR)",
      "Interest (INR)",
      "Int. Due (INR)",
      "Balance (INR)",
      "Total O/S (INR)",
      "Status",
    ]],
    body: filteredSchedule.map((row, index) => [
      index + 1,
      row.month,
      row.interestRate !== undefined ? formatRate(row.interestRate) : `${interestRate}%`,
      fmtNum(row.openingBalance),
      fmtNum(row.emi),
      fmtNum(row.principal),
      fmtNum(row.interest),
      fmtNum(row.interestDue),
      fmtNum(row.balance),
      fmtNum(row.totalOS),
      row.status,
    ]),
    styles: {
      font: "helvetica",
      fontSize: 7.8,
      cellPadding: 2.5,
      textColor: [18, 24, 32],
      lineColor: [221, 216, 206],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [18, 24, 32],
      textColor: [255, 254, 251],
      fontStyle: "bold",
      fontSize: 7.2,
      halign: "right",
    },
    alternateRowStyles: {
      fillColor: [250, 248, 244],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 12 },
      1: { halign: "left", cellWidth: 20, fontStyle: "bold" },
      2: { halign: "right", cellWidth: 15 },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
      7: { halign: "right", fontStyle: "bold" },
      8: { halign: "right" },
      9: { halign: "right", fontStyle: "bold" },
      10: { halign: "center", cellWidth: 20 },
    },
    didParseCell(hookData) {
      if (hookData.section === "head" && (hookData.column.index === 0 || hookData.column.index === 10)) {
        hookData.cell.styles.halign = "center";
      }
      if (hookData.section === "head" && hookData.column.index === 1) {
        hookData.cell.styles.halign = "left";
      }
      if (hookData.section === "body") {
        const rowObj = filteredSchedule[hookData.row.index];
        if (hookData.column.index === 2 && rowObj.rateChanged) {
          hookData.cell.styles.textColor = [168, 113, 38];
          hookData.cell.styles.fontStyle = "bold";
        }
        if (hookData.column.index === 7 && rowObj.interestDue > 0) {
          hookData.cell.styles.textColor = [164, 38, 57];
        }
        if (hookData.column.index === 9) {
          hookData.cell.styles.textColor = [14, 77, 69];
        }
        if (hookData.column.index === 10) {
          if (rowObj.status === "Overdue") {
            hookData.cell.styles.textColor = [164, 38, 57];
            hookData.cell.styles.fontStyle = "bold";
          } else if (rowObj.status === "Pending") {
            hookData.cell.styles.textColor = [168, 113, 38];
            hookData.cell.styles.fontStyle = "bold";
          } else {
            hookData.cell.styles.textColor = [14, 77, 69];
          }
        }
      }
    },
    didDrawPage() {
      const pageCount = doc.internal.getNumberOfPages();
      const pageCurrent = doc.internal.getCurrentPageInfo().pageNumber;
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 128, 140);
      doc.text(
        "All amounts expressed in Indian Rupees (INR). System-generated statement via Meridian Ledger.",
        14,
        pageHeight - 7
      );
      doc.text(
        `Page ${pageCurrent} of ${pageCount}`,
        pageWidth - 14,
        pageHeight - 7,
        { align: "right" }
      );
    },
  });

  doc.save("loan_schedule.pdf");
};
