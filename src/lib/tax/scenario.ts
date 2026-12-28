/**
 * Applying a what-if scenario to a stored tax profile.
 *
 * Shared by /api/tax/scenarios/calculate and /api/tax/scenarios/compare.
 * Compare is calculate run N times and ranked, so the mapping lives in one
 * place: two copies of "which field does additional401k land on" is two
 * chances to book a Roth conversion as a deduction in only one of them, and
 * the two endpoints would then disagree about the same scenario.
 */

import {
  describeContributionOverLimit,
  MAX_AMOUNT,
} from "@/lib/tax/entered-figures";
import type { TaxBracketCalculator } from "@/lib/tax/services/TaxBracketCalculator";
import type { TaxProfile } from "@/lib/tax/types/tax-profile.types";

/** Shape the mobile client declares as TaxScenarioInput. */
export interface ScenarioInput {
  name?: string;
  grossIncome?: number;
  additional401k?: number;
  additionalIra?: number;
  additionalHsa?: number;
  additionalCharitable?: number;
  capitalGainsRealized?: number;
  rothConversion?: number;
}

export const SCENARIO_AMOUNT_FIELDS = [
  "grossIncome",
  "additional401k",
  "additionalIra",
  "additionalHsa",
  "additionalCharitable",
  "capitalGainsRealized",
  "rothConversion",
] as const;

/** First validation error in `scenario`, or null when it is usable. */
export function validateScenario(scenario: ScenarioInput): string | null {
  if (!scenario?.name || typeof scenario.name !== "string") {
    return "name is required";
  }
  for (const field of SCENARIO_AMOUNT_FIELDS) {
    const value = scenario[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      return `${field} must be a non-negative number`;
    }
    if (value > MAX_AMOUNT) return `${field} is too large`;
  }
  return null;
}

/**
 * `profile` with the scenario applied, as a COPY.
 *
 * Contributions ADD to what the user has already put in this year — replacing
 * would silently discard existing contributions and understate the benefit of
 * the action being modelled. A Roth conversion is ordinary INCOME in the
 * conversion year, not a deduction; booking it the other way would tell
 * someone a conversion saves tax in the year they owe most on it.
 *
 * The calculator starts from grossIncome, so gains and conversions must be in
 * it as well as in their own field. Without that they carried no tax at all.
 */
export function applyScenario(
  profile: TaxProfile,
  scenario: ScenarioInput,
): TaxProfile {
  const gains = scenario.capitalGainsRealized ?? 0;
  const conversion = scenario.rothConversion ?? 0;
  return {
    ...profile,
    grossIncome:
      (scenario.grossIncome ?? profile.grossIncome) + gains + conversion,
    w2Income: scenario.grossIncome ?? profile.w2Income,

    ytd401kContribution:
      profile.ytd401kContribution + (scenario.additional401k ?? 0),
    ytdIraContribution:
      profile.ytdIraContribution + (scenario.additionalIra ?? 0),
    ytdHsaContribution:
      profile.ytdHsaContribution + (scenario.additionalHsa ?? 0),
    charitableDonations:
      profile.charitableDonations + (scenario.additionalCharitable ?? 0),

    capitalGainsLongTerm: profile.capitalGainsLongTerm + gains,
    otherIncome: profile.otherIncome + conversion,
  };
}

/** Shape the mobile client declares as TaxScenarioResult. */
export interface ScenarioResult {
  name: string;
  taxableIncome: number;
  federalTax: number;
  stateTax: number;
  totalTax: number;
  effectiveRate: number;
  marginalRate: number;
  takeHomePay: number;
}

export class ScenarioLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScenarioLimitError";
  }
}

/**
 * Work out one scenario from `profile`.
 *
 * @throws ScenarioLimitError when it needs a contribution above the legal limit
 */
export function runScenario(
  calculator: TaxBracketCalculator,
  profile: TaxProfile,
  scenario: ScenarioInput,
): ScenarioResult {
  const hypothetical = applyScenario(profile, scenario);
  const overLimit = describeContributionOverLimit(hypothetical);
  if (overLimit) throw new ScenarioLimitError(overLimit);

  const outcome = calculator.calculateTaxes(hypothetical);
  return {
    name: scenario.name as string,
    taxableIncome: outcome.taxableIncome,
    federalTax: outcome.federalTax,
    stateTax: outcome.stateTax,
    totalTax: outcome.totalTax,
    effectiveRate: outcome.effectiveRate,
    marginalRate: outcome.marginalRate,
    // Converted money moves from one retirement account to another. It is
    // taxed, but it never arrives as cash.
    takeHomePay: outcome.takeHomePay - (scenario.rothConversion ?? 0),
  };
}
