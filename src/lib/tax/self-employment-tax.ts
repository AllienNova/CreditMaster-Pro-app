/**
 * Self-employment tax (Schedule SE, Form 1040) and the SEP IRA limit that
 * depends on it (Publication 560, chapter 5). Both read on irs.gov 2026-12-27.
 *
 * Additional Medicare Tax is a separate tax on Form 8959. It is not part of
 * `tax` here, and half of it is not deductible.
 */

import type { FederalTaxFigures, FicaRates } from "./federal-tax-figures";

/** Schedule SE, line 4a. */
const NET_EARNINGS_FACTOR = 0.9235;

export interface SelfEmploymentTax {
  /** Schedule SE, line 6: earnings the tax applies to. */
  netEarnings: number;
  /** Schedule SE, line 12. */
  tax: number;
  /** Schedule SE, line 13: the half that comes off income. */
  deduction: number;
}

/**
 * @param netProfit Profit after business expenses.
 * @param socialSecurityWages Wages that already used part of the wage base.
 */
export function calculateSelfEmploymentTax(
  netProfit: number,
  socialSecurityWages: number,
  fica: FicaRates,
): SelfEmploymentTax {
  if (netProfit <= 0) return { netEarnings: 0, tax: 0, deduction: 0 };

  const netEarnings = netProfit * NET_EARNINGS_FACTOR;
  const wageBaseLeft = Math.max(
    0,
    fica.socialSecurityWageBase - socialSecurityWages,
  );
  const socialSecurity =
    Math.min(netEarnings, wageBaseLeft) *
    (fica.socialSecurityEmployee + fica.socialSecurityEmployer);
  const medicare =
    netEarnings * (fica.medicareEmployee + fica.medicareEmployer);
  const tax = socialSecurity + medicare;
  return { netEarnings, tax, deduction: tax * fica.selfEmploymentDeduction };
}

/**
 * The most a self-employed person can put in their own SEP IRA.
 *
 * The plan's 25% applies to earnings after the contribution itself, so the rate
 * on earnings before it is .25 / 1.25 = .20 (Rate Table for Self-Employed). The
 * worksheet's compensation cap (step 6) never binds at 25%, because 25% of it
 * is above the dollar limit in every supported year.
 */
export function calculateSepIraLimit(
  netProfit: number,
  socialSecurityWages: number,
  { fica, limits }: FederalTaxFigures,
): number {
  const { deduction } = calculateSelfEmploymentTax(
    netProfit,
    socialSecurityWages,
    fica,
  );
  const selfEmployedRate =
    limits.sepIraPercentLimit / (1 + limits.sepIraPercentLimit);
  const limit = Math.min(
    Math.max(0, netProfit - deduction) * selfEmployedRate,
    limits.sepIra,
  );
  return Math.round(limit * 100) / 100;
}
