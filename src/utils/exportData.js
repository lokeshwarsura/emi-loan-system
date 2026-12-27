/**
 * CSV and Excel downloads (loaded only when an export is requested).
 */
import { buildExportFilename } from "./loanMath.js";
import { buildScheduleXLSXBytes } from "./exportXLSX.js";
import { buildStatementModel } from "./statementModel.js";

const download = (parts, type, fileName) => {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const fileNameFor = (model, meta, extension) =>
  buildExportFilename({
    categoryLabel: meta.categoryLabel || "Loan",
    viewType: model.viewType,
    rows: model.rows,
    extension,
  });

// RFC 4180 escaping. Text starting like a formula is quoted out so that
// spreadsheet programs don't execute anything typed into a detail field.
const csvCell = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const buildScheduleCSV = (model) => {
  const { rows, summary } = model;
  const hasRefund = summary.totalRefund > 0;
  const lines = [];
  const add = (...cells) => lines.push(cells.map(csvCell).join(","));
  const section = (title, fields) => {
    if (fields.length === 0) return;
    add();
    add(title);
    fields.forEach(([label, value]) => add(label, value));
  };

  add(model.title);
  add(model.subtitle);
  add("Reference", model.refId);
  add("Generated", model.generatedAt);
  add("Records included", rows.length);
  add("Currency", "Indian Rupees (INR)");
  section("MEMBER DETAILS", model.members);
  section("LOAN DETAILS", model.loan.flat());

  add();
  add(
    "S. No.",
    "Month & Year",
    "Opening O/S",
    "ROI (%)",
    "EMI Amount",
    "Principal Paid",
    "Interest",
    "Interest Due",
    "Balance",
    "Total O/S",
    ...(hasRefund ? ["Refund"] : []),
    "Payment Status"
  );
  rows.forEach((row, index) =>
    add(
      index + 1,
      model.monthOf(row),
      Number(row.openingBalance) || 0,
      Number.isFinite(Number(row.interestRate)) ? Number(row.interestRate).toFixed(2) : "",
      Number(row.emi) || 0,
      model.principalOf(row),
      Number(row.interest) || 0,
      Number(row.interestDue) || 0,
      model.balanceOf(row),
      Number(row.totalOS) || 0,
      ...(hasRefund ? [Number(row.excess) || 0] : []),
      row.status || ""
    )
  );
  add(
    "",
    "TOTALS",
    "",
    "",
    summary.totalEMI,
    summary.totalPrincipal,
    summary.totalInterest,
    summary.closingInterestDue,
    summary.closingBalance,
    summary.closingTotalOS,
    ...(hasRefund ? [summary.totalRefund] : []),
    "Closing"
  );

  section("FINANCIAL SUMMARY", model.financial);
  section("REVISED EMI DETAILS", model.revised);

  // UTF-8 BOM so Excel reads non-ASCII text correctly
  return "\uFEFF" + lines.join("\r\n");
};

export const exportScheduleCSV = (rows, meta = {}) => {
  const model = buildStatementModel(rows, meta);
  download(
    [buildScheduleCSV(model)],
    "text/csv;charset=utf-8;",
    fileNameFor(model, meta, "csv")
  );
};

export const exportScheduleXLSX = (rows, meta = {}) => {
  const model = buildStatementModel(rows, meta);
  download(
    [buildScheduleXLSXBytes(model)],
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    fileNameFor(model, meta, "xlsx")
  );
};
