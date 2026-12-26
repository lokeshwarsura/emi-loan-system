/**
 * Read-only instalment count helper for the printed Financial Summary.
 * Does not modify any calculation engine data or payment statuses.
 *
 * Rules:
 * - Each instalment row is counted once.
 * - Zero-EMI instalments are never counted as Paid.
 * - Post-tenure "Closed" rows are excluded from instalment counts.
 */
export function getPrintInstalmentCounts(rows = []) {
  let paidCount = 0;
  let notPaidCount = 0;
  let closedCount = 0;

  for (const row of rows) {
    if (row.status === "Closed") {
      closedCount += 1;
      continue;
    }
    const emiNum = Number(row.emi) || 0;
    if (row.status === "Paid" && emiNum > 0) {
      paidCount += 1;
    } else {
      notPaidCount += 1;
    }
  }

  return {
    paidCount,
    notPaidCount,
    closedCount,
    totalInstalments: paidCount + notPaidCount,
  };
}
