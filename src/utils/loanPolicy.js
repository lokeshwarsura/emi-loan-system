import {
  INTEREST_RATE_SCHEDULE,
  formatDateReadable,
  formatRate,
  normalizeDateKey,
} from "./loanMath.js";

/**
 * ============================================================
 * CENTRALIZED MULTI-CATEGORY LOAN INTEREST POLICY ENGINE
 * Reuses Modification 1's INTEREST_RATE_SCHEDULE directly and
 * feeds the resolved rate into the existing loanMath engine.
 * ============================================================
 */

export const REVISED_APPLICATION_CUTOFF = "2026-08-01";
export const REVISED_APPLICATION_CUTOFF_LABEL = "01-08-2026";
export const PENAL_RATE = 11;
export const EDUCATION_REVISED_RATE = 8;
export const OPEN_PLOT_REVISED_RATE = 9;

// Education Loan Historical Interest Rate Schedule (Domestic & Abroad)
export const EDUCATION_RATE_SCHEDULE = [
  {
    id: "edu-1",
    from: "2006-06-30",
    to: "2010-10-31",
    fromLabel: "30-06-2006",
    toLabel: "31-10-2010",
    rate: 9.5,
  },
  {
    id: "edu-2",
    from: "2010-11-01",
    to: "2011-03-31",
    fromLabel: "01-11-2010",
    toLabel: "31-03-2011",
    rate: 9.0,
  },
  {
    id: "edu-3",
    from: "2011-04-01",
    to: "2026-07-31",
    fromLabel: "01-04-2011",
    toLabel: "31-07-2026",
    rate: 8.5,
  },
  {
    id: "edu-4",
    from: "2026-08-01",
    to: null,
    fromLabel: "01-08-2026",
    toLabel: "Till Date",
    rate: 8.0,
  },
];

// Personal Loan & Daughter Marriage Loan Historical Schedule
export const PERSONAL_MARRIAGE_RATE_SCHEDULE = [
  {
    id: "pm-1",
    from: "2003-04-01",
    to: "2006-03-31",
    fromLabel: "01-04-2003",
    toLabel: "31-03-2006",
    rate: 13.0,
  },
  {
    id: "pm-2",
    from: "2006-04-01",
    to: null,
    fromLabel: "01-04-2006",
    toLabel: "Till Date",
    rate: 11.0,
  },
];

// Reuse Modification 1's home-loan schedule verbatim
export const HOUSE_RATE_SCHEDULE = INTEREST_RATE_SCHEDULE;

export const LOAN_CATEGORIES = [
  {
    id: "HOUSE",
    label: "House Loan",
    subcategories: [
      { id: "HOUSE_CONSTRUCTION", label: "House Construction" },
      { id: "HOUSE_RBH", label: "Ready Built House (RBH)" },
      { id: "HOUSE_RBF", label: "Ready Built Flat (RBF)" },
      { id: "HOUSE_OPEN_PLOT", label: "Open Plot" },
    ],
  },
  {
    id: "EDUCATION",
    label: "Education Loan",
    subcategories: [
      { id: "EDUCATION_DOMESTIC", label: "Domestic Education Loan" },
      { id: "EDUCATION_ABROAD", label: "Abroad Education Loan" },
    ],
  },
  {
    id: "DAUGHTER_MARRIAGE",
    label: "Daughter Marriage Loan",
    subcategories: [],
  },
  {
    id: "PERSONAL",
    label: "Personal Loan",
    subcategories: [],
  },
];

export const getCategoryConfig = (categoryId) =>
  LOAN_CATEGORIES.find((cat) => cat.id === categoryId) || LOAN_CATEGORIES[0];

export const getDefaultSubcategory = (categoryId) => {
  const category = getCategoryConfig(categoryId);
  return category.subcategories.length > 0 ? category.subcategories[0].id : "";
};

export const getSubcategoryConfig = (categoryId, subcategoryId) => {
  const category = getCategoryConfig(categoryId);
  if (category.subcategories.length === 0) return null;
  return (
    category.subcategories.find((sub) => sub.id === subcategoryId) ||
    category.subcategories[0]
  );
};

export const getCategoryRateSchedule = (categoryId) => {
  if (categoryId === "EDUCATION") return EDUCATION_RATE_SCHEDULE;
  if (categoryId === "PERSONAL" || categoryId === "DAUGHTER_MARRIAGE") {
    return PERSONAL_MARRIAGE_RATE_SCHEDULE;
  }
  return HOUSE_RATE_SCHEDULE;
};

export const getScheduleTitle = (categoryId) => {
  if (categoryId === "EDUCATION") return "Education Loan Rate Schedule";
  if (categoryId === "PERSONAL") return "Personal Loan Rate Schedule";
  if (categoryId === "DAUGHTER_MARRIAGE") {
    return "Daughter Marriage Loan Rate Schedule";
  }
  return "House Loan Rate Schedule";
};

export const findPeriodInSchedule = (schedule, dateInput) => {
  const key = normalizeDateKey(dateInput);
  if (!key) return null;
  return (
    schedule.find(
      (period) => key >= period.from && (period.to === null || key <= period.to)
    ) || null
  );
};

/**
 * Central interest-rate policy evaluator.
 * Selection priority:
 * 1. Penal Case -> flat 11.00% replacing normal periodic rates.
 * 2. Fixed Manual mode -> user-supplied rate (preserves existing manual control).
 * 3. Category + Subcategory + Application Date eligibility for revised rates:
 *    - Education (Domestic / Abroad), applied on or after 01-08-2026 -> fixed 8.00%.
 *    - House Loan -> Open Plot, applied on or after 01-08-2026 -> fixed 9.00%.
 * 4. Normal historical periodic schedule for the selected loan category.
 */
export const evaluateInterestPolicy = ({
  loanCategory = "HOUSE",
  loanSubcategory = "HOUSE_CONSTRUCTION",
  applicationDate = "",
  loanStartDate = "",
  caseType = "normal",
  autoPeriodicRate = true,
  fallbackRate = 11,
} = {}) => {
  const category = getCategoryConfig(loanCategory);
  const subcategory = getSubcategoryConfig(category.id, loanSubcategory);
  const schedule = getCategoryRateSchedule(category.id);
  const scheduleTitle = getScheduleTitle(category.id);
  const categoryLabel = category.label;
  const subcategoryLabel = subcategory ? subcategory.label : null;
  const classificationLabel = subcategoryLabel
    ? `${categoryLabel} · ${subcategoryLabel}`
    : categoryLabel;

  const appDateKey = normalizeDateKey(applicationDate);
  const loanStartKey = normalizeDateKey(loanStartDate);
  const isPostCutoff =
    Boolean(appDateKey) && appDateKey >= REVISED_APPLICATION_CUTOFF;
  const isPenal = caseType === "penal";
  const earliestPeriod = schedule[0];

  // Priority 1: Penal Case override (flat 11.00%, never stacked)
  if (isPenal) {
    return {
      mode: "penal",
      isPenal: true,
      isFixedByPolicy: true,
      fixedRate: PENAL_RATE,
      schedule,
      scheduleTitle,
      categoryLabel,
      subcategoryLabel,
      classificationLabel,
      badgeLabel: "Penal Flat",
      shortRuleLabel: `Penal Case · Flat ${formatRate(PENAL_RATE)}`,
      reason: `Penal Case override active: a flat ${formatRate(
        PENAL_RATE
      )} p.a. rate replaces the normal ${categoryLabel} schedule from Loan Sanctioned Date (${
        loanStartKey ? formatDateReadable(loanStartKey) : "not set"
      }) to Till Date. It is not added on top of the normal rate.`,
      cutoffNote: null,
      earliestDateLabel: earliestPeriod.fromLabel,
      resolvePeriod: () => null,
      resolveRate: () => PENAL_RATE,
    };
  }

  // Priority 2: Fixed Manual override (preserves original manual ROI feature)
  if (!autoPeriodicRate) {
    const manualRate = Number(fallbackRate);
    return {
      mode: "manual",
      isPenal: false,
      isFixedByPolicy: false,
      fixedRate: manualRate,
      schedule,
      scheduleTitle,
      categoryLabel,
      subcategoryLabel,
      classificationLabel,
      badgeLabel: "Fixed Manual",
      shortRuleLabel: `Manual Fixed · ${formatRate(manualRate)}`,
      reason: `Fixed Manual mode is enabled, applying a constant ${formatRate(
        manualRate
      )} p.a. instead of the ${categoryLabel} historical periodic schedule.`,
      cutoffNote: null,
      earliestDateLabel: earliestPeriod.fromLabel,
      resolvePeriod: () => null,
      resolveRate: () => manualRate,
    };
  }

  // Priority 3A: Education Loan (Domestic & Abroad) — Application Date >= 01-08-2026
  if (category.id === "EDUCATION" && isPostCutoff) {
    return {
      mode: "policy_fixed",
      isPenal: false,
      isFixedByPolicy: true,
      fixedRate: EDUCATION_REVISED_RATE,
      schedule,
      scheduleTitle,
      categoryLabel,
      subcategoryLabel,
      classificationLabel,
      badgeLabel: "Policy Fixed",
      shortRuleLabel: `Revised Education Rate · ${formatRate(
        EDUCATION_REVISED_RATE
      )}`,
      reason: `${subcategoryLabel} application dated ${formatDateReadable(
        appDateKey
      )} is on or after ${REVISED_APPLICATION_CUTOFF_LABEL}, so the revised fixed rate of ${formatRate(
        EDUCATION_REVISED_RATE
      )} p.a. applies (same policy for both Domestic and Abroad Education Loans).`,
      cutoffNote: `Revised ${formatRate(
        EDUCATION_REVISED_RATE
      )} applies to applications on or after ${REVISED_APPLICATION_CUTOFF_LABEL}.`,
      earliestDateLabel: earliestPeriod.fromLabel,
      resolvePeriod: () => EDUCATION_RATE_SCHEDULE[EDUCATION_RATE_SCHEDULE.length - 1],
      resolveRate: () => EDUCATION_REVISED_RATE,
    };
  }

  // Priority 3B: House Loan -> Open Plot ONLY — Application Date >= 01-08-2026
  if (
    category.id === "HOUSE" &&
    subcategory?.id === "HOUSE_OPEN_PLOT" &&
    isPostCutoff
  ) {
    return {
      mode: "policy_fixed",
      isPenal: false,
      isFixedByPolicy: true,
      fixedRate: OPEN_PLOT_REVISED_RATE,
      schedule,
      scheduleTitle,
      categoryLabel,
      subcategoryLabel,
      classificationLabel,
      badgeLabel: "Open Plot Revised",
      shortRuleLabel: `Revised Open Plot · ${formatRate(OPEN_PLOT_REVISED_RATE)}`,
      reason: `Open Plot application dated ${formatDateReadable(
        appDateKey
      )} is on or after ${REVISED_APPLICATION_CUTOFF_LABEL}, so the revised ${formatRate(
        OPEN_PLOT_REVISED_RATE
      )} p.a. rate applies (revised upward from the previous 6.75% rate). House Construction, RBH, and RBF are unaffected.`,
      cutoffNote: `Previous Open Plot rate was 6.75%; revised to ${formatRate(
        OPEN_PLOT_REVISED_RATE
      )} effective ${REVISED_APPLICATION_CUTOFF_LABEL}.`,
      earliestDateLabel: earliestPeriod.fromLabel,
      resolvePeriod: () => null,
      resolveRate: () => OPEN_PLOT_REVISED_RATE,
    };
  }

  // Priority 4: Normal historical periodic interest-rate schedule
  let reason;
  let cutoffNote = null;

  if (category.id === "EDUCATION") {
    reason = appDateKey
      ? `${subcategoryLabel} application dated ${formatDateReadable(
          appDateKey
        )} is before ${REVISED_APPLICATION_CUTOFF_LABEL}, so it follows the normal Education Loan periodic rate schedule by EMI date.`
      : `${subcategoryLabel} uses the normal Education Loan periodic rate schedule by EMI date. Set Application Date on or after ${REVISED_APPLICATION_CUTOFF_LABEL} for the fixed ${formatRate(
          EDUCATION_REVISED_RATE
        )} rate.`;
    cutoffNote = `Applications on or after ${REVISED_APPLICATION_CUTOFF_LABEL} qualify for fixed ${formatRate(
      EDUCATION_REVISED_RATE
    )}.`;
  } else if (category.id === "HOUSE" && subcategory?.id === "HOUSE_OPEN_PLOT") {
    reason = appDateKey
      ? `Open Plot application dated ${formatDateReadable(
          appDateKey
        )} is before ${REVISED_APPLICATION_CUTOFF_LABEL}, so it continues on the normal House Loan periodic rate schedule (Modification 1).`
      : `Open Plot uses the normal House Loan periodic rate schedule (Modification 1). Applications on or after ${REVISED_APPLICATION_CUTOFF_LABEL} receive ${formatRate(
          OPEN_PLOT_REVISED_RATE
        )}.`;
    cutoffNote = `Previous Open Plot rate 6.75% (from 01-01-2025); ${formatRate(
      OPEN_PLOT_REVISED_RATE
    )} applies to applications on or after ${REVISED_APPLICATION_CUTOFF_LABEL}.`;
  } else if (category.id === "HOUSE") {
    reason = `${subcategoryLabel} continues on the normal House Loan periodic interest-rate schedule (Modification 1). The Open Plot 9.00% revision does not apply to this subcategory.`;
  } else {
    reason = `${categoryLabel} follows the historical periodic schedule (13.00% from 01-04-2003 to 31-03-2006; 11.00% from 01-04-2006 to Till Date) matched by each EMI date.`;
  }

  return {
    mode: "periodic",
    isPenal: false,
    isFixedByPolicy: false,
    fixedRate: null,
    schedule,
    scheduleTitle,
    categoryLabel,
    subcategoryLabel,
    classificationLabel,
    badgeLabel: "Auto Periodic",
    shortRuleLabel: `Normal Periodic · ${categoryLabel}`,
    reason,
    cutoffNote,
    earliestDateLabel: earliestPeriod.fromLabel,
    resolvePeriod: (emiDate) => findPeriodInSchedule(schedule, emiDate),
    resolveRate: (emiDate, manualFallback = fallbackRate) => {
      const period = findPeriodInSchedule(schedule, emiDate);
      return period ? period.rate : Number(manualFallback);
    },
  };
};
