/**
 * Which recorded deductions count when someone itemizes, and how much.
 *
 * Only four of the app's categories are Schedule A lines. Student loan
 * interest, self-employment costs and retirement contributions come off income
 * whether or not a person itemizes, so adding them here would recommend
 * itemizing to people who are better off with the standard deduction.
 */

import {
  getSaltFloor,
  limitStateAndLocalTax,
  TaxFigureUnavailableError,
  type FederalFilingKey,
  type FederalTaxFigures,
} from "@/lib/tax/federal-tax-figures";

const IN_FULL = ["charitable", "mortgage_interest"] as const;

/** Schedule A, line 3: medical costs count above 7.5% of income. */
const MEDICAL_FLOOR_RATE = 0.075;

export interface ItemizedTotal {
  total: number;
  /** Plain sentences saying what was limited or left out. */
  notes: string[];
}

export function totalItemizedDeductions(
  figures: FederalTaxFigures,
  filingKey: FederalFilingKey,
  amounts: ReadonlyMap<string, number>,
  income: number | undefined,
): ItemizedTotal {
  const notes: string[] = [];
  let total = IN_FULL.reduce((sum, id) => sum + (amounts.get(id) ?? 0), 0);

  const taxPaid = amounts.get("state_local_tax") ?? 0;
  // Before a year's limit is published, only the amount certain to be allowed
  // is counted. Failing here would hide the whole summary.
  const limit =
    categoryLimit(figures, filingKey, "state_local_tax", income) ??
    getSaltFloor(filingKey);
  const allowedTax = Math.min(taxPaid, limit);
  if (allowedTax < taxPaid) {
    notes.push(
      figures.salt
        ? "State and local taxes are counted up to the yearly limit."
        : `The ${figures.taxYear} limit on state and local taxes is not published yet, so only part of yours is counted.`,
    );
  }
  total += allowedTax;

  const medical = amounts.get("medical") ?? 0;
  if (medical > 0) {
    if (income) {
      total += Math.max(0, medical - income * MEDICAL_FLOOR_RATE);
      notes.push("Medical costs count only above 7.5% of your income.");
    } else {
      notes.push(
        "Medical costs are left out because they count only above 7.5% of your income, and we do not have your income.",
      );
    }
  }

  const counted = new Set<string>([...IN_FULL, "state_local_tax", "medical"]);
  if ([...amounts].some(([id, value]) => value > 0 && !counted.has(id))) {
    notes.push(
      "Other deductions you recorded are not part of itemizing, so they are not in this comparison.",
    );
  }
  return { total, notes };
}

/**
 * The most that can count in a category for the year, or undefined when there
 * is no set limit or the year's limit is not published.
 */
export function categoryLimit(
  figures: FederalTaxFigures,
  filingKey: FederalFilingKey,
  categoryId: string,
  income: number | undefined,
): number | undefined {
  if (categoryId === "student_loan_interest") {
    return figures.studentLoanInterestMax;
  }
  if (categoryId !== "state_local_tax") return undefined;
  try {
    return limitStateAndLocalTax(figures, filingKey, Infinity, income ?? 0);
  } catch (error) {
    if (error instanceof TaxFigureUnavailableError) return undefined;
    throw error;
  }
}
