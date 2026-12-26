/**
 * Lightweight Zero-Dependency ECMA-376 (.xlsx) Workbook Exporter
 * --------------------------------------------------------------
 * Generates a real two-worksheet Excel workbook directly from the
 * existing Meridian Ledger engine output without modifying any
 * calculations or introducing external dependencies.
 *
 * Worksheets:
 *   1. Loan Summary        — Loan parameters, financial summary & status breakdown
 *   2. Transaction Details — Full 11-column schedule with frozen header,
 *                            AutoFilter, INR number formats & Totals row
 */

const textEncoder = new TextEncoder();

// Standard IEEE 802.3 CRC-32 table for valid PKZIP entries
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const writeU16 = (view, offset, value) => view.setUint16(offset, value & 0xffff, true);
const writeU32 = (view, offset, value) => view.setUint32(offset, value >>> 0, true);

/**
 * Minimal PKZIP 2.0 (STORE method 0) packager compatible with
 * Microsoft Excel, Google Sheets, LibreOffice Calc, and macOS Preview.
 */
const buildZipBytes = (files) => {
  const localChunks = [];
  const centralChunks = [];
  let localOffset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.name);
    const dataBytes =
      typeof file.content === "string"
        ? textEncoder.encode(file.content)
        : file.content;
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    writeU32(lv, 0, 0x04034b50); // signature
    writeU16(lv, 4, 20); // version needed (2.0)
    writeU16(lv, 6, 0x0800); // UTF-8 filename flag
    writeU16(lv, 8, 0); // compression method: STORE
    writeU16(lv, 10, 0); // mod time
    writeU16(lv, 12, 0x5d21); // mod date (valid DOS date)
    writeU32(lv, 14, checksum);
    writeU32(lv, 18, size);
    writeU32(lv, 22, size);
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0); // extra len
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central Directory File Header (46 bytes + filename)
    const cdHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdHeader.buffer);
    writeU32(cv, 0, 0x02014b50); // signature
    writeU16(cv, 4, 20); // version made by
    writeU16(cv, 6, 20); // version needed
    writeU16(cv, 8, 0x0800); // UTF-8 filename flag
    writeU16(cv, 10, 0); // STORE
    writeU16(cv, 12, 0);
    writeU16(cv, 14, 0x5d21);
    writeU32(cv, 16, checksum);
    writeU32(cv, 20, size);
    writeU32(cv, 24, size);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0); // extra len
    writeU16(cv, 32, 0); // comment len
    writeU16(cv, 34, 0); // disk start
    writeU16(cv, 36, 0); // internal attr
    writeU32(cv, 38, 0); // external attr
    writeU32(cv, 42, localOffset);
    cdHeader.set(nameBytes, 46);

    centralChunks.push(cdHeader);
    localOffset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50);
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, files.length);
  writeU16(ev, 10, files.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, localOffset);
  writeU16(ev, 20, 0);

  const totalSize = localOffset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  result.set(eocd, pos);
  return result;
};

// Escape XML text & strip invalid XML 1.0 control characters
const xmlEsc = (val) =>
  String(val ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const colLetter = (index) => {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

const ref = (row1, col0) => `${colLetter(col0)}${row1}`;

const cellStr = (row1, col0, value, styleId) =>
  `<c r="${ref(row1, col0)}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(value)}</t></is></c>`;

const cellNum = (row1, col0, value, styleId) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return `<c r="${ref(row1, col0)}" s="${styleId}"/>`;
  }
  return `<c r="${ref(row1, col0)}" s="${styleId}" t="n"><v>${num}</v></c>`;
};

const cellBlank = (row1, col0, styleId) =>
  `<c r="${ref(row1, col0)}" s="${styleId}"/>`;

/**
 * Style indices (matches <cellXfs> array order in buildStylesXml below)
 */
const S = {
  PLAIN: 0,
  TITLE: 1,
  SUBTITLE: 2,
  SECTION: 3,
  TH_L: 4,
  TH_C: 5,
  TH_R: 6,
  TEXT_L: 7,
  TEXT_L_Z: 8,
  INT_C: 9,
  INT_C_Z: 10,
  ROI_R: 11,
  ROI_R_Z: 12,
  INR_R: 13,
  INR_R_Z: 14,
  INR_DEC_R: 15,
  INR_DEC_R_Z: 16,
  INR_BOLD_R: 17,
  INR_BOLD_R_Z: 18,
  INR_DEC_BOLD_R: 19,
  INR_DEC_BOLD_R_Z: 20,
  INR_RED_R: 21,
  INR_RED_R_Z: 22,
  INR_DEC_RED_R: 23,
  INR_DEC_RED_R_Z: 24,
  STATUS_PAID: 25,
  STATUS_PENDING: 26,
  STATUS_OVERDUE: 27,
  STATUS_NEUTRAL: 28,
  TOTAL_L: 29,
  TOTAL_C: 30,
  TOTAL_INR_R: 31,
  TOTAL_INR_DEC_R: 32,
  TOTAL_INR_RED_R: 33,
  TOTAL_INR_DEC_RED_R: 34,
  SUM_LABEL: 35,
  SUM_VAL_TEXT: 36,
  SUM_VAL_TEXT_RED: 37,
  SUM_VAL_INR: 38,
  SUM_VAL_INR_DEC: 39,
  SUM_VAL_INR_BOLD: 40,
  SUM_VAL_INR_DEC_BOLD: 41,
  SUM_VAL_INR_RED: 42,
  SUM_VAL_INR_DEC_RED: 43,
  SUM_VAL_COUNT: 44,
  SUM_NOTE: 45,
};

const buildStylesXml = () => {
  // numFmts (custom IDs >= 164 per ECMA-376)
  // 164: INR integer, 165: INR decimals (if needed), 166: ROI 2dp, 167: Count
  const numFmts = [
    `<numFmt numFmtId="164" formatCode="[$₹-4009]#,##0;-[$₹-4009]#,##0;[$₹-4009]0"/>`,
    `<numFmt numFmtId="165" formatCode="[$₹-4009]#,##0.00;-[$₹-4009]#,##0.00;[$₹-4009]0.00"/>`,
    `<numFmt numFmtId="166" formatCode="0.00"/>`,
    `<numFmt numFmtId="167" formatCode="#,##0"/>`,
  ];

  // fonts
  const fonts = [
    /* 0 */ `<font><sz val="10"/><color rgb="FF26384B"/><name val="Calibri"/></font>`,
    /* 1 */ `<font><b/><sz val="10"/><color rgb="FF26384B"/><name val="Calibri"/></font>`,
    /* 2 */ `<font><b/><sz val="14"/><color rgb="FF26384B"/><name val="Calibri"/></font>`,
    /* 3 */ `<font><sz val="9"/><color rgb="FF718096"/><name val="Calibri"/></font>`,
    /* 4 */ `<font><b/><sz val="9.5"/><color rgb="FF26384B"/><name val="Calibri"/></font>`,
    /* 5 */ `<font><b/><sz val="9.5"/><color rgb="FF1C6542"/><name val="Calibri"/></font>`,
    /* 6 */ `<font><b/><sz val="9.5"/><color rgb="FF945E0E"/><name val="Calibri"/></font>`,
    /* 7 */ `<font><b/><sz val="9.5"/><color rgb="FF9E2C32"/><name val="Calibri"/></font>`,
    /* 8 */ `<font><b/><sz val="9.5"/><color rgb="FF607080"/><name val="Calibri"/></font>`,
    /* 9 */ `<font><b/><sz val="10"/><color rgb="FF9E2C32"/><name val="Calibri"/></font>`,
    /* 10 */ `<font><b/><sz val="10.5"/><color rgb="FF26384B"/><name val="Calibri"/></font>`,
    /* 11 */ `<font><b/><sz val="10.5"/><color rgb="FF9E2C32"/><name val="Calibri"/></font>`,
    /* 12 */ `<font><i/><sz val="8.5"/><color rgb="FF718096"/><name val="Calibri"/></font>`,
  ];

  // fills (indices 0 & 1 are mandatory in OOXML)
  const fills = [
    /* 0 */ `<fill><patternFill patternType="none"/></fill>`,
    /* 1 */ `<fill><patternFill patternType="gray125"/></fill>`,
    /* 2 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFEAF3FC"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 3 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 4 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFEEF7F2"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 5 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFFDF7EA"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 6 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFFDF2F2"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 7 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFF3F5F8"/><bgColor indexed="64"/></patternFill></fill>`,
    /* 8 */ `<fill><patternFill patternType="solid"><fgColor rgb="FFD8E9F8"/><bgColor indexed="64"/></patternFill></fill>`,
  ];

  // borders
  const bdrLine = (side, style, rgb) =>
    `<${side} style="${style}"><color rgb="${rgb}"/></${side}>`;
  const borders = [
    /* 0 */ `<border><left/><right/><top/><bottom/><diagonal/></border>`,
    /* 1 */ `<border><left/><right/><top/>${bdrLine("bottom", "thin", "FFE6ECF2")}<diagonal/></border>`,
    /* 2 */ `<border><left/><right/>${bdrLine("top", "thin", "FFD8E9F8")}${bdrLine("bottom", "medium", "FF8FB8DA")}<diagonal/></border>`,
    /* 3 */ `<border><left/><right/>${bdrLine("top", "thin", "FF8FB8DA")}${bdrLine("bottom", "medium", "FF8FB8DA")}<diagonal/></border>`,
    /* 4 */ `<border>${bdrLine("left", "thin", "FFE6ECF2")}${bdrLine("right", "thin", "FFE6ECF2")}${bdrLine("top", "thin", "FFE6ECF2")}${bdrLine("bottom", "thin", "FFE6ECF2")}<diagonal/></border>`,
    /* 5 */ `<border>${bdrLine("left", "medium", "FF8FB8DA")}${bdrLine("right", "thin", "FFE6ECF2")}${bdrLine("top", "thin", "FFD8E9F8")}${bdrLine("bottom", "thin", "FFD8E9F8")}<diagonal/></border>`,
    /* 6 */ `<border><left/><right/><top/>${bdrLine("bottom", "medium", "FF8FB8DA")}<diagonal/></border>`,
  ];

  const xf = (numFmtId, fontId, fillId, borderId, halign, wrap = false) =>
    `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="${numFmtId ? 1 : 0}" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${halign}" vertical="center"${wrap ? ' wrapText="1"' : ""}/></xf>`;

  // Ordered strictly matching S.* constants above (0..45)
  const cellXfs = [
    /* 0 PLAIN */ xf(0, 0, 0, 0, "left"),
    /* 1 TITLE */ xf(0, 2, 2, 0, "left"),
    /* 2 SUBTITLE */ xf(0, 3, 2, 6, "left"),
    /* 3 SECTION */ xf(0, 4, 8, 5, "left"),
    /* 4 TH_L */ xf(0, 4, 2, 2, "left", true),
    /* 5 TH_C */ xf(0, 4, 2, 2, "center", true),
    /* 6 TH_R */ xf(0, 4, 2, 2, "right", true),
    /* 7 TEXT_L */ xf(0, 0, 0, 1, "left"),
    /* 8 TEXT_L_Z */ xf(0, 0, 3, 1, "left"),
    /* 9 INT_C */ xf(167, 0, 0, 1, "center"),
    /* 10 INT_C_Z */ xf(167, 0, 3, 1, "center"),
    /* 11 ROI_R */ xf(166, 0, 0, 1, "right"),
    /* 12 ROI_R_Z */ xf(166, 0, 3, 1, "right"),
    /* 13 INR_R */ xf(164, 0, 0, 1, "right"),
    /* 14 INR_R_Z */ xf(164, 0, 3, 1, "right"),
    /* 15 INR_DEC_R */ xf(165, 0, 0, 1, "right"),
    /* 16 INR_DEC_R_Z */ xf(165, 0, 3, 1, "right"),
    /* 17 INR_BOLD_R */ xf(164, 1, 0, 1, "right"),
    /* 18 INR_BOLD_R_Z */ xf(164, 1, 3, 1, "right"),
    /* 19 INR_DEC_BOLD_R */ xf(165, 1, 0, 1, "right"),
    /* 20 INR_DEC_BOLD_R_Z */ xf(165, 1, 3, 1, "right"),
    /* 21 INR_RED_R */ xf(164, 9, 0, 1, "right"),
    /* 22 INR_RED_R_Z */ xf(164, 9, 3, 1, "right"),
    /* 23 INR_DEC_RED_R */ xf(165, 9, 0, 1, "right"),
    /* 24 INR_DEC_RED_R_Z */ xf(165, 9, 3, 1, "right"),
    /* 25 STATUS_PAID */ xf(0, 5, 4, 1, "center"),
    /* 26 STATUS_PENDING */ xf(0, 6, 5, 1, "center"),
    /* 27 STATUS_OVERDUE */ xf(0, 7, 6, 1, "center"),
    /* 28 STATUS_NEUTRAL */ xf(0, 8, 7, 1, "center"),
    /* 29 TOTAL_L */ xf(0, 1, 2, 3, "left"),
    /* 30 TOTAL_C */ xf(0, 4, 2, 3, "center"),
    /* 31 TOTAL_INR_R */ xf(164, 1, 2, 3, "right"),
    /* 32 TOTAL_INR_DEC_R */ xf(165, 1, 2, 3, "right"),
    /* 33 TOTAL_INR_RED_R */ xf(164, 9, 2, 3, "right"),
    /* 34 TOTAL_INR_DEC_RED_R */ xf(165, 9, 2, 3, "right"),
    /* 35 SUM_LABEL */ xf(0, 0, 3, 4, "left"),
    /* 36 SUM_VAL_TEXT */ xf(0, 1, 0, 4, "left"),
    /* 37 SUM_VAL_TEXT_RED */ xf(0, 9, 6, 4, "left"),
    /* 38 SUM_VAL_INR */ xf(164, 1, 0, 4, "right"),
    /* 39 SUM_VAL_INR_DEC */ xf(165, 1, 0, 4, "right"),
    /* 40 SUM_VAL_INR_BOLD */ xf(164, 10, 2, 4, "right"),
    /* 41 SUM_VAL_INR_DEC_BOLD */ xf(165, 10, 2, 4, "right"),
    /* 42 SUM_VAL_INR_RED */ xf(164, 11, 6, 4, "right"),
    /* 43 SUM_VAL_INR_DEC_RED */ xf(165, 11, 6, 4, "right"),
    /* 44 SUM_VAL_COUNT */ xf(167, 1, 0, 4, "right"),
    /* 45 SUM_NOTE */ xf(0, 12, 0, 0, "left", true),
  ];

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="${numFmts.length}">${numFmts.join("")}</numFmts>
  <fonts count="${fonts.length}">${fonts.join("")}</fonts>
  <fills count="${fills.length}">${fills.join("")}</fills>
  <borders count="${borders.length}">${borders.join("")}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${cellXfs.length}">${cellXfs.join("")}</cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
};

const hasFraction = (val) => {
  const n = Number(val);
  return Number.isFinite(n) && Math.abs(n - Math.round(n)) > 1e-6;
};

const buildSummarySheetXml = ({
  docTitle,
  statementLabel,
  refId,
  generatedAt,
  meta,
  summary,
  useDecimals,
  formatDateReadable,
  formatRate,
}) => {
  const rowsXml = [];
  const merges = [];
  let r = 1;

  const pushRow = (cells, height) => {
    const htAttr = height ? ` ht="${height}" customHeight="1"` : "";
    rowsXml.push(`<row r="${r}"${htAttr}>${cells.join("")}</row>`);
    r += 1;
  };

  // Title banner
  pushRow([cellStr(r, 0, `Loan Outstanding Statement — ${docTitle}`, S.TITLE), cellBlank(r, 1, S.TITLE)], 30);
  merges.push(`A${r - 1}:B${r - 1}`);
  pushRow(
    [
      cellStr(r, 0, `Ref: ${refId}   |   Generated: ${generatedAt}   |   Currency: INR (₹)`, S.SUBTITLE),
      cellBlank(r, 1, S.SUBTITLE),
    ],
    20
  );
  merges.push(`A${r - 1}:B${r - 1}`);

  // Blank spacer
  pushRow([], 10);

  const pushSection = (title) => {
    pushRow([cellStr(r, 0, title, S.SECTION), cellBlank(r, 1, S.SECTION)], 22);
    merges.push(`A${r - 1}:B${r - 1}`);
  };

  const moneyStyle = useDecimals ? S.SUM_VAL_INR_DEC : S.SUM_VAL_INR;
  const totalStyle =
    summary.closingInterestDue > 0
      ? useDecimals
        ? S.SUM_VAL_INR_DEC_RED
        : S.SUM_VAL_INR_RED
      : useDecimals
      ? S.SUM_VAL_INR_DEC_BOLD
      : S.SUM_VAL_INR_BOLD;

  const isPenal = meta.caseType === "penal";
  const roiText = isPenal
    ? "11.00% (Penal flat override)"
    : meta.rateSummaryLabel ||
      (meta.interestRate !== undefined ? formatRate(meta.interestRate) : "N/A");

  // Section 1: Loan Information
  pushSection("LOAN INFORMATION");
  const loanInfoRows = [
    ["Application Name", "Loan Outstanding Statement", "text"],
    ["Statement Type", statementLabel, "text"],
    ["Statement Reference", refId, "text"],
    ["Generated On", generatedAt, "text"],
    ["Loan Category", meta.categoryLabel || "N/A", "text"],
    ["Loan Subcategory", meta.subcategoryLabel || "N/A", "text"],
    ["Case Classification", isPenal ? "Penal Case (11.00% flat)" : "Normal Case", isPenal ? "text_red" : "text"],
    ["Sanctioned Loan Amount (₹)", meta.loanAmount, "money"],
    ["Application Date", meta.applicationDate ? formatDateReadable(meta.applicationDate) : "N/A", "text"],
    ["Loan Sanctioned Date", meta.loanStartDate ? formatDateReadable(meta.loanStartDate) : "N/A", "text"],
    ["EMI Start Date", meta.startMonth ? formatDateReadable(meta.startMonth) : "N/A", "text"],
    ["Tenure (Months)", Number(meta.tenure) || 0, "count"],
    ["Applicable Interest Rate", roiText, "text"],
    ["Base Monthly EMI (₹)", meta.originalEMI, "money"],
  ];

  for (const [label, value, kind] of loanInfoRows) {
    let valCell;
    if (kind === "money") valCell = cellNum(r, 1, value, moneyStyle);
    else if (kind === "count") valCell = cellNum(r, 1, value, S.SUM_VAL_COUNT);
    else if (kind === "text_red") valCell = cellStr(r, 1, value, S.SUM_VAL_TEXT_RED);
    else valCell = cellStr(r, 1, value, S.SUM_VAL_TEXT);
    pushRow([cellStr(r, 0, label, S.SUM_LABEL), valCell], 20);
  }

  pushRow([], 10);

  // Section 2: Financial Summary
  pushSection("FINANCIAL SUMMARY");
  const finRows = [
    ["Total Principal Paid (₹)", summary.totalPrincipal, moneyStyle],
    ["Total Interest (₹)", summary.totalInterest, moneyStyle],
    ["Outstanding Principal / Balance (₹)", summary.closingBalance, moneyStyle],
    [
      "Outstanding Interest Due (₹)",
      summary.closingInterestDue,
      summary.closingInterestDue > 0
        ? useDecimals
          ? S.SUM_VAL_INR_DEC_RED
          : S.SUM_VAL_INR_RED
        : moneyStyle,
    ],
    ["Total O/S (Balance + Interest Due) (₹)", summary.closingTotalOS, totalStyle],
  ];
  for (const [label, value, styleId] of finRows) {
    pushRow([cellStr(r, 0, label, S.SUM_LABEL), cellNum(r, 1, value, styleId)], 21);
  }

  pushRow([], 10);

  // Section 3: Payment Status Breakdown
  pushSection("PAYMENT STATUS BREAKDOWN");
  const statusRows = [
    ["Paid Installments", summary.paidCount],
    ["Pending Installments", summary.pendingCount],
    ["Overdue Installments", summary.overdueCount],
    ["No Payment Installments", summary.noPaymentCount],
  ];
  if (summary.closedCount > 0) {
    statusRows.push(["Closed Months", summary.closedCount]);
  }
  statusRows.push(["Total Records Exported", summary.rowCount]);

  for (const [label, count] of statusRows) {
    pushRow([cellStr(r, 0, label, S.SUM_LABEL), cellNum(r, 1, count, S.SUM_VAL_COUNT)], 20);
  }

  pushRow([], 8);
  pushRow(
    [
      cellStr(
        r,
        0,
        "Note: All monetary values in this workbook are stored as true numeric cells in INR (₹), matching Loan Outstanding Statement's calculation engine exactly. Total Interest Due reflects the closing unpaid balance without double-counting carried-forward arrears.",
        S.SUM_NOTE
      ),
      cellBlank(r, 1, S.PLAIN),
    ],
    34
  );
  merges.push(`A${r - 1}:B${r - 1}`);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0" showGridLines="0">
      <pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>
    <col min="1" max="1" width="38" customWidth="1"/>
    <col min="2" max="2" width="32" customWidth="1"/>
  </cols>
  <sheetData>${rowsXml.join("")}</sheetData>
  <mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>
  <pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>
  <pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="1"/>
</worksheet>`;
};

const statusStyleFor = (status) => {
  if (status === "Paid") return S.STATUS_PAID;
  if (status === "Pending") return S.STATUS_PENDING;
  if (status === "Overdue") return S.STATUS_OVERDUE;
  return S.STATUS_NEUTRAL;
};

const buildTransactionsSheetXml = ({
  rows,
  summary,
  useDecimals,
  formatExportMonthYear,
  getRowPrincipal,
  getRowBalance,
}) => {
  const headers = [
    ["Serial Number", S.TH_C, 15],
    ["Month & Year", S.TH_L, 21],
    ["ROI (%)", S.TH_R, 12],
    ["Opening Balance (₹)", S.TH_R, 22],
    ["EMI Amount (₹)", S.TH_R, 19],
    ["Principal Paid (₹)", S.TH_R, 20],
    ["Interest (₹)", S.TH_R, 18],
    ["Interest Due (₹)", S.TH_R, 19],
    ["Balance (₹)", S.TH_R, 20],
    ["Total O/S (₹)", S.TH_R, 20],
    ["Payment Status", S.TH_C, 18],
  ];

  const colsXml = headers
    .map(
      ([, , width], i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`
    )
    .join("");

  const rowsXml = [];
  // Row 1: Header row (frozen + AutoFilter enabled)
  rowsXml.push(
    `<row r="1" ht="26" customHeight="1">${headers
      .map(([title, styleId], c) => cellStr(1, c, title, styleId))
      .join("")}</row>`
  );

  // Transaction rows (Row 2 .. N+1)
  rows.forEach((row, idx) => {
    const r = idx + 2;
    const zebra = idx % 2 === 1;
    const inrStyle = useDecimals
      ? zebra
        ? S.INR_DEC_R_Z
        : S.INR_DEC_R
      : zebra
      ? S.INR_R_Z
      : S.INR_R;
    const inrBold = useDecimals
      ? zebra
        ? S.INR_DEC_BOLD_R_Z
        : S.INR_DEC_BOLD_R
      : zebra
      ? S.INR_BOLD_R_Z
      : S.INR_BOLD_R;
    const inrRed = useDecimals
      ? zebra
        ? S.INR_DEC_RED_R_Z
        : S.INR_DEC_RED_R
      : zebra
      ? S.INR_RED_R_Z
      : S.INR_RED_R;

    const interestDueVal = Number(row.interestDue) || 0;
    const roiVal = Number(row.interestRate);
    const cells = [
      cellNum(r, 0, idx + 1, zebra ? S.INT_C_Z : S.INT_C),
      cellStr(r, 1, formatExportMonthYear(row), zebra ? S.TEXT_L_Z : S.TEXT_L),
      Number.isFinite(roiVal)
        ? cellNum(r, 2, roiVal, zebra ? S.ROI_R_Z : S.ROI_R)
        : cellBlank(r, 2, zebra ? S.ROI_R_Z : S.ROI_R),
      cellNum(r, 3, Number(row.openingBalance) || 0, inrStyle),
      cellNum(r, 4, Number(row.emi) || 0, inrStyle),
      cellNum(r, 5, Number(getRowPrincipal(row)) || 0, inrStyle),
      cellNum(r, 6, Number(row.interest) || 0, inrStyle),
      cellNum(r, 7, interestDueVal, interestDueVal > 0 ? inrRed : inrStyle),
      cellNum(r, 8, Number(getRowBalance(row)) || 0, inrStyle),
      cellNum(r, 9, Number(row.totalOS) || 0, interestDueVal > 0 ? inrRed : inrBold),
      cellStr(r, 10, row.status || "", statusStyleFor(row.status)),
    ];
    rowsXml.push(`<row r="${r}" ht="20" customHeight="1">${cells.join("")}</row>`);
  });

  // Blank separator row before Totals so AutoFilter sorting never touches Totals
  const filterEndRow = Math.max(1, rows.length + 1);
  const totalRow = rows.length + 3;
  const totalMoneyStyle = useDecimals ? S.TOTAL_INR_DEC_R : S.TOTAL_INR_R;
  const totalRedStyle =
    summary.closingInterestDue > 0
      ? useDecimals
        ? S.TOTAL_INR_DEC_RED_R
        : S.TOTAL_INR_RED_R
      : totalMoneyStyle;

  rowsXml.push(`<row r="${rows.length + 2}" ht="8" customHeight="1"></row>`);
  rowsXml.push(
    `<row r="${totalRow}" ht="23" customHeight="1">${[
      cellStr(totalRow, 0, "TOTALS", S.TOTAL_C),
      cellStr(
        totalRow,
        1,
        `${rows.length} ${rows.length === 1 ? "record" : "records"}`,
        S.TOTAL_L
      ),
      cellBlank(totalRow, 2, S.TOTAL_L),
      cellBlank(totalRow, 3, S.TOTAL_L),
      cellNum(totalRow, 4, summary.totalEMI, totalMoneyStyle),
      cellNum(totalRow, 5, summary.totalPrincipal, totalMoneyStyle),
      cellNum(totalRow, 6, summary.totalInterest, totalMoneyStyle),
      cellNum(totalRow, 7, summary.closingInterestDue, totalRedStyle),
      cellNum(totalRow, 8, summary.closingBalance, totalMoneyStyle),
      cellNum(totalRow, 9, summary.closingTotalOS, totalRedStyle),
      cellStr(totalRow, 10, "Closing", S.TOTAL_C),
    ].join("")}</row>`
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml.join("")}</sheetData>
  <autoFilter ref="A1:K${filterEndRow}"/>
  <pageMargins left="0.35" right="0.35" top="0.45" bottom="0.45" header="0.2" footer="0.2"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
};

/**
 * Generates raw .xlsx binary bytes (Uint8Array) — exported cleanly for unit testing.
 */
export const buildScheduleXLSXBytes = (rows, meta, helpers) => {
  const {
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
  } = helpers;

  const useDecimals = rows.some(
    (row) =>
      hasFraction(row.openingBalance) ||
      hasFraction(row.emi) ||
      hasFraction(getRowPrincipal(row)) ||
      hasFraction(row.interest) ||
      hasFraction(row.interestDue) ||
      hasFraction(getRowBalance(row)) ||
      hasFraction(row.totalOS)
  );

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Loan Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Transaction Details" sheetId="2" r:id="rId2"/>
  </sheets>
  <definedNames>
    <definedName name="_xlnm.Print_Titles" localSheetId="1">&apos;Transaction Details&apos;!$1:$1</definedName>
  </definedNames>
  <calcPr fullCalcOnLoad="1"/>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const sheet1Xml = buildSummarySheetXml({
    docTitle,
    statementLabel,
    refId,
    generatedAt,
    meta,
    summary,
    useDecimals,
    formatDateReadable,
    formatRate,
  });

  const sheet2Xml = buildTransactionsSheetXml({
    rows,
    summary,
    useDecimals,
    formatExportMonthYear,
    getRowPrincipal,
    getRowBalance,
  });

  return buildZipBytes([
    { name: "[Content_Types].xml", content: contentTypesXml },
    { name: "_rels/.rels", content: rootRelsXml },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRelsXml },
    { name: "xl/styles.xml", content: buildStylesXml() },
    { name: "xl/worksheets/sheet1.xml", content: sheet1Xml },
    { name: "xl/worksheets/sheet2.xml", content: sheet2Xml },
  ]);
};
