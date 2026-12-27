import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import boldFontUrl from "../assets/fonts/NotoSans-Bold.ttf?url";
import regularFontUrl from "../assets/fonts/NotoSans-Regular.ttf?url";
import {
  buildExportFilename,
  buildStatementReference,
  computeStatementSummary,
  formatDateReadable,
  formatExportMonthYear,
  formatExportTimestamp,
  formatINR,
  formatRate,
  sortRowsChronologically,
} from "./loanMath.js";
import { getPrintInstalmentCounts } from "./printSummary.js";

/**
 * A4 portrait statement laid out to match the browser print view.
 * Read-only over the engine output; no figures are calculated here.
 */

const COLORS = {
  ink: [38, 52, 77],
  secondary: [68, 85, 112],
  muted: [113, 128, 150],
  line: [220, 229, 242],
  royal: [32, 81, 213],
  indigo: [48, 45, 131],
  subtle: [249, 251, 255],
  headBg: [234, 242, 255],
  footBg: [239, 244, 252],
  softBlue: [234, 242, 255],
  powder: [206, 221, 247],
  paid: [28, 101, 66],
  paidSoft: [236, 247, 241],
  amber: [148, 94, 14],
  crimson: [158, 44, 50],
  crimsonSoft: [253, 242, 242],
  neutral: [96, 112, 128],
  white: [255, 255, 255],
};

const STATUS_COLORS = {
  Paid: COLORS.paid,
  Pending: COLORS.amber,
  Overdue: COLORS.crimson,
  "No Payment": COLORS.neutral,
  Closed: COLORS.neutral,
};

const PAGE = { left: 8, top: 10, bottom: 12 };
const FONT = "NotoSans";

// The built-in PDF fonts have no ₹ glyph, so a Unicode font is embedded
const loadFont = async (doc, url, fileName, style) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Font could not be loaded.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  doc.addFileToVFS(fileName, btoa(binary));
  doc.addFont(fileName, FONT, style);
};

const write = (doc, text, x, y, { size = 7, bold = false, color = COLORS.ink, ...options } = {}) => {
  doc.setFont(FONT, bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(text, x, y, options);
};

const box = (doc, x, y, w, h, fill = COLORS.subtle, border = COLORS.line) => {
  doc.setFillColor(...fill);
  doc.setDrawColor(...border);
  doc.setLineWidth(0.2);
  doc.roundedRect(x, y, w, h, 1, 1, "FD");
};

const accentBar = (doc, x, y, h) => {
  doc.setFillColor(...COLORS.royal);
  doc.rect(x, y, 0.8, h, "F");
};

// Label above value, wrapping the value inside its cell; returns the height used
const field = (doc, label, value, x, y, width, { valueSize = 7.4, color = COLORS.ink } = {}) => {
  write(doc, label, x, y + 2.8, { size: 5.8, color: COLORS.muted });
  doc.setFont(FONT, "bold");
  doc.setFontSize(valueSize);
  const lines = doc.splitTextToSize(String(value), width - 3);
  write(doc, lines, x, y + 6.2, { size: valueSize, bold: true, color });
  return 6.2 + (lines.length - 1) * 3 + 2;
};

const monthYearLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "—";
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
};

const dayMonthYear = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value.split("-").reverse().join("-") : "—";

const COLUMNS = {
  outstanding: {
    head: ["S. No.", "Month & year", "Opening O/S", "Applicable ROI", "EMI amount", "Principal paid", "Interest", "Balance", "Total O/S", "Payment status"],
    widths: [5, 14, 11.5, 7.5, 10, 10, 9, 11.5, 11.5, 10],
    order: ["no", "month", "opening", "roi", "emi", "principal", "interest", "balance", "totalOS", "status"],
  },
  scheduler: {
    head: ["Sl. No", "Month", "ROI", "Opening balance", "EMI", "Principal", "Interest", "Balance", "Total O/S", "Payment status"],
    widths: [5, 9.5, 7, 12, 10.5, 10.5, 9.5, 12.5, 12.5, 11],
    order: ["no", "month", "roi", "opening", "emi", "principal", "interest", "balance", "totalOS", "status"],
  },
};

export const createSchedulePDF = async ({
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
  caseType = "normal",
  applicationDate,
  statementRef,
  customerDetails = [],
  revisedEmi = null,
}) => {
  const rows = sortRowsChronologically(filteredSchedule || []);
  const summary = computeStatementSummary(rows);
  const isOutstanding = viewType === "outstanding";
  const isPenal = caseType === "penal";
  const refId =
    statementRef ||
    buildStatementReference({ loanCategory, startMonth, tenure, viewType });
  const generated = formatExportTimestamp(new Date());

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  await Promise.all([
    loadFont(doc, regularFontUrl, "NotoSans-Regular.ttf", "normal"),
    loadFont(doc, boldFontUrl, "NotoSans-Bold.ttf", "bold"),
  ]);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const left = PAGE.left;
  const right = pageWidth - PAGE.left;
  const width = right - left;
  const limit = pageHeight - PAGE.bottom;

  // Letterhead
  let y = PAGE.top;
  doc.setFillColor(...COLORS.indigo);
  doc.roundedRect(left, y, 8, 8, 1.6, 1.6, "F");
  doc.setDrawColor(...COLORS.white);
  doc.setLineWidth(0.5);
  doc.line(left + 1.8, y + 5.8, left + 3.3, y + 4);
  doc.line(left + 3.3, y + 4, left + 4.6, y + 5);
  doc.line(left + 4.6, y + 5, left + 6.3, y + 2.3);
  write(doc, "Loan Outstanding Statement", left + 10.5, y + 4, { size: 12, bold: true, color: COLORS.indigo });
  write(
    doc,
    `${isOutstanding ? "Outstanding Balance Statement" : "Loan Account Statement"}${isPenal ? "  ·  Penal Case (11.00% flat)" : ""}`,
    left + 10.5,
    y + 7.6,
    { size: 7.2, color: COLORS.muted }
  );
  write(doc, `Ref: ${refId}`, right, y + 2.5, { size: 6.9, bold: true, align: "right" });
  write(doc, `Generated: ${generated}`, right, y + 5.6, { size: 6.9, color: COLORS.secondary, align: "right" });
  write(doc, `Records included: ${rows.length}`, right, y + 8.7, { size: 6.9, color: COLORS.secondary, align: "right" });
  y += 11;
  doc.setDrawColor(...COLORS.royal);
  doc.setLineWidth(0.45);
  doc.line(left, y, right, y);
  y += 2.5;

  // Member details (only the fields filled in the dialog)
  if (customerDetails.length > 0) {
    const colW = (width - 6) / 3;
    const rowHeights = [];
    doc.setFont(FONT, "bold");
    doc.setFontSize(7.4);
    for (let i = 0; i < customerDetails.length; i += 3) {
      const lines = customerDetails
        .slice(i, i + 3)
        .map((d) => doc.splitTextToSize(String(d.value), colW - 3).length);
      rowHeights.push(8.2 + (Math.max(...lines) - 1) * 3);
    }
    const height = 6 + rowHeights.reduce((sum, h) => sum + h, 0);
    box(doc, left, y, width, height);
    accentBar(doc, left, y, height);
    write(doc, "MEMBER DETAILS", left + 3, y + 4, { size: 6.2, bold: true, color: COLORS.muted });
    let rowY = y + 5.5;
    customerDetails.forEach((detail, i) => {
      field(doc, detail.title, detail.value, left + 3 + (i % 3) * colW, rowY, colW);
      if (i % 3 === 2) rowY += rowHeights[Math.floor(i / 3)];
    });
    y += height + 2;
  }

  // Loan summary grid
  const roi = isPenal
    ? "11.00% (Penal flat)"
    : autoPeriodicRate
      ? rateSummaryLabel || formatRate(interestRate)
      : `${interestRate || 0}%`;
  const grid = [
    [
      ["Loan category", categoryLabel || "—"],
      ["Subcategory", subcategoryLabel || "N/A"],
      ["Classification", isPenal ? "Penal Case" : "Normal Case", isPenal ? COLORS.crimson : COLORS.ink],
      ["Sanctioned amount", formatINR(loanAmount)],
      ["Applicable ROI", roi],
    ],
    [
      ...(applicationDate ? [["Application date", formatDateReadable(applicationDate)]] : []),
      ["EMI start date", formatDateReadable(startMonth)],
      ["Base monthly EMI", formatINR(originalEMI)],
    ],
  ];
  const gridRowH = 9;
  box(doc, left, y, width, gridRowH * 2);
  doc.line(left, y + gridRowH, right, y + gridRowH);
  grid.forEach((cells, r) => {
    const cellW = width / cells.length;
    cells.forEach(([label, value, color], c) => {
      const x = left + c * cellW;
      if (c > 0) doc.line(x, y + r * gridRowH, x, y + (r + 1) * gridRowH);
      field(doc, label, value, x + 2, y + r * gridRowH + 0.5, cellW, { color });
    });
  });
  y += gridRowH * 2 + 3.5;
  write(
    doc,
    `All monetary amounts are expressed in Indian Rupees (INR). Showing ${rows.length} chronological ${rows.length === 1 ? "record" : "records"}.`,
    left,
    y,
    { size: 6.6, color: COLORS.muted }
  );
  y += 2;

  // Statement table
  const layout = COLUMNS[isOutstanding ? "outstanding" : "scheduler"];
  const emiCol = layout.order.indexOf("emi");
  const statusCol = layout.order.indexOf("status");
  const totalOSCol = layout.order.indexOf("totalOS");
  const alignFor = (key) => (key === "no" || key === "status" ? "center" : key === "month" ? "left" : "right");

  const body = rows.map((row, index) => {
    const tags = [
      row.extended ? "Extended" : "",
      row.isCurrentMonth ? "Current" : "",
    ].filter(Boolean);
    const month = isOutstanding ? formatExportMonthYear(row) : row.month;
    const emi = row.source === "closed" ? "—" : formatINR(row.emi);
    const values = {
      no: isOutstanding ? index + 1 : String(index + 1).padStart(2, "0"),
      month: tags.length ? `${month}\n${tags.join(" · ")}` : month,
      opening: formatINR(row.openingBalance),
      roi: formatRate(row.interestRate ?? interestRate),
      emi: row.excess > 0 ? `${emi}\nRefund ${formatINR(row.excess)}` : emi,
      principal: formatINR(row.principal !== undefined ? row.principal : row.actualPrincipalPaid),
      interest: formatINR(row.interest),
      balance: formatINR(row.balance !== undefined ? row.balance : row.closingBalance),
      totalOS: formatINR(row.totalOS),
      status: row.status,
    };
    return layout.order.map((key) => values[key]);
  });

  const totalEMI = formatINR(summary.totalEMI);
  const foot = [[
    {
      content: `${isOutstanding ? "Statement" : "Ledger"} totals (${rows.length} ${rows.length === 1 ? "month" : "months"})`,
      colSpan: 4,
      styles: { halign: "left" },
    },
    summary.totalRefund > 0 ? `${totalEMI}\nRefund ${formatINR(summary.totalRefund)}` : totalEMI,
    formatINR(summary.totalPrincipal),
    formatINR(summary.totalInterest),
    formatINR(summary.closingBalance),
    formatINR(summary.closingTotalOS),
    { content: "Closing", styles: { halign: "center" } },
  ]];

  autoTable(doc, {
    startY: y,
    margin: { left, right: PAGE.left, top: PAGE.top, bottom: PAGE.bottom + 2 },
    head: [layout.head],
    body,
    foot,
    showHead: "everyPage",
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    theme: "plain",
    styles: {
      font: FONT,
      fontSize: 6.6,
      textColor: COLORS.ink,
      cellPadding: { top: 0.9, bottom: 0.9, left: 1, right: 1 },
      valign: "middle",
      lineColor: COLORS.line,
      lineWidth: { bottom: 0.15 },
    },
    headStyles: {
      fillColor: COLORS.headBg,
      fontStyle: "bold",
      fontSize: 6.3,
      valign: "bottom",
      lineColor: COLORS.royal,
      lineWidth: { bottom: 0.5 },
    },
    footStyles: {
      fillColor: COLORS.footBg,
      fontStyle: "bold",
      lineColor: COLORS.royal,
      lineWidth: { top: 0.35 },
    },
    columnStyles: Object.fromEntries(
      layout.widths.map((percent, i) => [i, { cellWidth: (width * percent) / 100 }])
    ),
    didParseCell({ section, column, row, cell }) {
      const key = layout.order[column.index];
      if (!(section === "foot" && (cell.colSpan > 1 || column.index === statusCol))) {
        cell.styles.halign = alignFor(key);
      }
      if (section !== "body") return;
      const data = rows[row.index];
      if (data.isCurrentMonth) cell.styles.fillColor = COLORS.softBlue;
      if (key === "month" || column.index === totalOSCol) cell.styles.fontStyle = "bold";
      if (column.index === totalOSCol && Number(data.interestDue) > 0) {
        cell.styles.textColor = COLORS.crimson;
      }
      if (key === "roi" && data.rateChanged) cell.styles.fontStyle = "bold";
      if (column.index === emiCol && data.excess > 0) cell.styles.textColor = COLORS.amber;
      if (column.index === statusCol) {
        cell.styles.textColor = STATUS_COLORS[data.status] || COLORS.ink;
        cell.styles.fontStyle = "bold";
      }
    },
  });

  y = doc.lastAutoTable.finalY + 3;
  const ensureSpace = (height) => {
    if (y + height > limit) {
      doc.addPage();
      y = PAGE.top;
    }
  };

  // Financial summary (same six figures as the printout)
  const counts = getPrintInstalmentCounts(rows);
  const summaryH = 27;
  ensureSpace(summaryH);
  box(doc, left, y, width, summaryH);
  accentBar(doc, left, y, summaryH);
  write(doc, "FINANCIAL SUMMARY", left + 4, y + 4.5, { size: 6.6, bold: true, color: COLORS.indigo });
  const third = (width - 8) / 3;
  const at = (i) => left + 4 + i * third;
  const big = { valueSize: 8.4 };
  field(doc, "Total EMI Amount", formatINR(summary.totalEMI), at(0), y + 6, third, big);
  field(doc, "Total Principal Amount Paid", formatINR(summary.totalPrincipal), at(1), y + 6, third, big);
  field(doc, "Total Interest Paid", formatINR(summary.totalInterestPaid), at(2), y + 6, third, big);
  doc.setDrawColor(...COLORS.line);
  doc.line(at(0), y + 16, at(1) - 3, y + 16);
  field(doc, "Total Outstanding Balance", formatINR(summary.closingTotalOS), at(0), y + 16.5, third, {
    valueSize: 9,
    color: COLORS.indigo,
  });
  box(doc, at(1), y + 16.5, third - 3, 9, COLORS.paidSoft, COLORS.paidSoft);
  field(doc, "No. of Instalments Paid", counts.paidCount, at(1) + 1.5, y + 16.8, third, {
    valueSize: 9,
    color: COLORS.paid,
  });
  const unpaid = counts.notPaidCount > 0;
  box(doc, at(2), y + 16.5, third - 3, 9, unpaid ? COLORS.crimsonSoft : COLORS.white, unpaid ? COLORS.crimsonSoft : COLORS.line);
  field(doc, "No. of Instalments Not Paid", counts.notPaidCount, at(2) + 1.5, y + 16.8, third, {
    valueSize: 9,
    color: unpaid ? COLORS.crimson : COLORS.ink,
  });
  y += summaryH + 2;

  // Revised EMI details (only when enabled, as in the printout)
  if (revisedEmi) {
    const height = 16;
    ensureSpace(height);
    box(doc, left, y, width, height);
    accentBar(doc, left, y, height);
    write(doc, "REVISED EMI DETAILS", left + 4, y + 4.5, { size: 6.6, bold: true, color: COLORS.indigo });
    const quarter = (width - 8) / 4;
    const amount =
      revisedEmi.emi === null
        ? "—"
        : `${formatINR(revisedEmi.emi)}${revisedEmi.roiNote ? ` @ ${revisedEmi.roiNote}` : ""}`;
    [
      ["No. of Instalments", revisedEmi.instalments || "—"],
      ["Revised EMI Amount", amount],
      ["Effected from Salary of", monthYearLabel(revisedEmi.effectiveMonth)],
      ["Paid On", dayMonthYear(revisedEmi.paidOn)],
    ].forEach(([label, value], i) => {
      field(doc, label, value, left + 4 + i * quarter, y + 6, quarter);
    });
  }

  // Running footer
  const totalPages = doc.internal.getNumberOfPages();
  const footerY = pageHeight - 5.5;
  const footer = { size: 6.5, color: COLORS.muted };
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    write(doc, "Loan Outstanding Statement  ·  All amounts in INR", left, footerY, footer);
    write(doc, `Ref: ${refId}`, pageWidth / 2, footerY, { ...footer, align: "center" });
    write(doc, `Page ${page} of ${totalPages}`, right, footerY, { ...footer, align: "right" });
  }

  return {
    doc,
    fileName: buildExportFilename({ categoryLabel, viewType, rows, extension: "pdf" }),
  };
};

export const exportSchedulePDF = async (options) => {
  const { doc, fileName } = await createSchedulePDF(options);
  doc.save(fileName);
};
