/**
 * Content shared by the CSV and Excel statements, in the same order as the
 * printed statement. Read-only over the engine output.
 */
import {
  buildStatementReference,
  computeStatementSummary,
  formatDateReadable,
  formatExportMonthYear,
  formatExportTimestamp,
  formatRate,
  sortRowsChronologically,
} from "./loanMath.js";
import { getPrintInstalmentCounts } from "./printSummary.js";

const monthYear = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "—";
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
};

const dayMonthYear = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value.split("-").reverse().join("-") : "—";

// A field is [label, value, kind] where kind is "money", "count" or "text"
export const buildStatementModel = (rowsInput, meta = {}) => {
  const rows = sortRowsChronologically(rowsInput || []);
  const summary = computeStatementSummary(rows);
  const counts = getPrintInstalmentCounts(rows);
  const viewType = meta.viewType || "scheduler";
  const isPenal = meta.caseType === "penal";
  const roi = isPenal
    ? "11.00% (Penal flat)"
    : meta.autoPeriodicRate === false
      ? `${meta.interestRate || 0}%`
      : meta.rateSummaryLabel || formatRate(meta.interestRate);

  const revised = meta.revisedEmi;

  return {
    rows,
    summary,
    viewType,
    isPenal,
    title: "Loan Outstanding Statement",
    subtitle: `${viewType === "outstanding" ? "Outstanding Balance Statement" : "Loan Account Statement"}${isPenal ? " · Penal Case (11.00% flat)" : ""}`,
    refId:
      meta.statementRef ||
      buildStatementReference({
        loanCategory: meta.loanCategory,
        startMonth: meta.startMonth,
        tenure: meta.tenure,
        viewType,
      }),
    generatedAt: formatExportTimestamp(new Date()),
    members: (meta.customerDetails || []).map((d) => [d.title, d.value, "text"]),
    loan: [
      [
        ["Loan category", meta.categoryLabel || "N/A", "text"],
        ["Subcategory", meta.subcategoryLabel || "N/A", "text"],
        ["Classification", isPenal ? "Penal Case" : "Normal Case", "text"],
        ["Sanctioned amount", Number(meta.loanAmount) || 0, "money"],
        ["Applicable ROI", roi, "text"],
      ],
      [
        ...(meta.applicationDate
          ? [["Application date", formatDateReadable(meta.applicationDate), "text"]]
          : []),
        ["EMI start date", formatDateReadable(meta.startMonth), "text"],
        ["Tenure (months)", Number(meta.tenure) || 0, "count"],
        ["Base monthly EMI", Number(meta.originalEMI) || 0, "money"],
      ],
    ],
    financial: [
      ["Total EMI Amount", summary.totalEMI, "money"],
      ["Total Principal Amount Paid", summary.totalPrincipal, "money"],
      ["Total Interest Paid", summary.totalInterestPaid, "money"],
      ["Total Outstanding Balance", summary.closingTotalOS, "money"],
      ["No. of Instalments Paid", counts.paidCount, "count"],
      ["No. of Instalments Not Paid", counts.notPaidCount, "count"],
      ...(summary.totalRefund > 0
        ? [["Excess To Be Refunded", summary.totalRefund, "money"]]
        : []),
    ],
    revised: revised
      ? [
          ["No. of Instalments", revised.instalments || "—", "text"],
          revised.emi === null
            ? ["Revised EMI Amount", "—", "text"]
            : ["Revised EMI Amount", revised.emi, "money"],
          ["Effected from Salary of", monthYear(revised.effectiveMonth), "text"],
          ["Paid On", dayMonthYear(revised.paidOn), "text"],
        ]
      : [],
    monthOf: (row) =>
      `${formatExportMonthYear(row)}${row.extended ? " (Extended)" : ""}`,
    principalOf: (row) =>
      Number(row.principal !== undefined ? row.principal : row.actualPrincipalPaid) || 0,
    balanceOf: (row) =>
      Number(row.balance !== undefined ? row.balance : row.closingBalance) || 0,
  };
};
