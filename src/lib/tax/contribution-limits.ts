/**
 * What one person may put into, and deduct for, each tax-advantaged account.
 *
 * IRA rules: Publication 590-A (2025), Worksheets 1-2 and 2-2. HSA rules:
 * Publication 969. Both read on irs.gov 2026-12-27. Dollar amounts come from
 * ./federal-tax-figures.
 */

import {
  toFederalFilingKey,
  type FederalTaxFigures,
  type PhaseOutRange,
} from "./federal-tax-figures";
import { calculateSelfEmploymentTax } from "./self-employment-tax";
import {
  FilingStatus,
  TaxAccountType,
  type TaxProfile,
} from "./types/tax-profile.types";

const CATCH_UP_AGE = 50;
const HSA_CATCH_UP_AGE = 55;
/** Pub. 590-A: inside a phase-out range the limit is never below this. */
const MINIMUM_PHASED_LIMIT = 200;
const PHASED_LIMIT_ROUNDING = 10;

const WORKPLACE_PLAN_TYPES: readonly TaxAccountType[] = [
  TaxAccountType.TRADITIONAL_401K,
  TaxAccountType.ROTH_401K,
  TaxAccountType.SEP_IRA,
  TaxAccountType.SIMPLE_IRA,
];

const roundToCents = (amount: number) => Math.round(amount * 100) / 100;
const usd = (amount: number) => `$${amount.toLocaleString("en-US")}`;
const isAtLeast = (profile: TaxProfile, age: number) =>
  (profile.age ?? 0) >= age;

/** `limit` shrunk across the range, rounded up to $10 and never under $200. */
function phaseOutLimit(
  limit: number,
  { start, end }: PhaseOutRange,
  modifiedAgi: number,
): number {
  if (modifiedAgi <= start) return limit;
  if (modifiedAgi >= end) return 0;
  const reduced = (limit * (end - modifiedAgi)) / (end - start);
  // Rounding to cents first stops 3,500.0000001 becoming 3,510.
  const roundedUp =
    Math.ceil(roundToCents(reduced) / PHASED_LIMIT_ROUNDING) *
    PHASED_LIMIT_ROUNDING;
  return Math.min(limit, Math.max(MINIMUM_PHASED_LIMIT, roundedUp));
}

/**
 * Pay that counts for an IRA: wages after 401(k) deferrals, plus net
 * self-employment earnings after half of the tax on them. A loss does not
 * reduce wages.
 */
function getCompensation(
  profile: TaxProfile,
  { fica }: FederalTaxFigures,
): number {
  const profit = profile.isSelfEmployed
    ? Math.max(0, profile.selfEmploymentIncome)
    : 0;
  const { deduction } = calculateSelfEmploymentTax(
    profit,
    profile.w2Income,
    fica,
  );
  return Math.max(
    0,
    profile.w2Income + profit - deduction - profile.ytd401kContribution,
  );
}

function getStatutoryIraLimit(
  profile: TaxProfile,
  { limits }: FederalTaxFigures,
): number {
  return limits.ira + getIraCatchUp(profile, limits.iraCatchUp);
}

export function getIraCatchUp(profile: TaxProfile, catchUp: number): number {
  return isAtLeast(profile, CATCH_UP_AGE) ? catchUp : 0;
}

/** The most one person may put into all of their IRAs. */
export function getIraLimit(
  profile: TaxProfile,
  figures: FederalTaxFigures,
): number {
  return roundToCents(
    Math.min(
      getStatutoryIraLimit(profile, figures),
      getCompensation(profile, figures),
    ),
  );
}

/**
 * On a joint return either spouse's pay counts, so a low limit may only mean
 * the other spouse's pay was not entered.
 */
export function getSpousalPayNote(
  profile: TaxProfile,
  figures: FederalTaxFigures,
): string | null {
  const isCutByPay =
    getIraLimit(profile, figures) < getStatutoryIraLimit(profile, figures);
  return isCutByPay &&
    profile.filingStatus === FilingStatus.MARRIED_FILING_JOINTLY
    ? "This limit is based on the pay in your profile. On a joint return, your spouse's pay counts too."
    : null;
}

/** Known from an account on file, or from money put into a plan this year. */
export function isCoveredByWorkplacePlan(profile: TaxProfile): boolean {
  return (
    profile.ytd401kContribution > 0 ||
    profile.accounts.some(({ accountType }) =>
      WORKPLACE_PLAN_TYPES.includes(accountType),
    )
  );
}

/** Worksheet 1-2: how much of a traditional IRA contribution is deductible. */
export function getDeductibleIraLimit(
  profile: TaxProfile,
  figures: FederalTaxFigures,
  modifiedAgi: number,
): number {
  const limit = getIraLimit(profile, figures);
  if (!isCoveredByWorkplacePlan(profile)) return limit;
  const phased = phaseOutLimit(
    getStatutoryIraLimit(profile, figures),
    figures.traditionalIraPhaseOut[toFederalFilingKey(profile.filingStatus)],
    modifiedAgi,
  );
  return Math.min(limit, phased);
}

/**
 * Set when the deduction was assumed to be full only because no plan at work is
 * on file, at an income where a plan would reduce it.
 */
export function getPlanAssumptionNote(
  profile: TaxProfile,
  figures: FederalTaxFigures,
  modifiedAgi: number,
): string | null {
  const { start } =
    figures.traditionalIraPhaseOut[toFederalFilingKey(profile.filingStatus)];
  return !isCoveredByWorkplacePlan(profile) && modifiedAgi > start
    ? "This assumes no plan at work covers you or your spouse. If one does, less of it may be deductible, or none."
    : null;
}

/** Worksheet 2-2, before other IRA contributions are taken off. */
export function getRothIraLimit(
  profile: TaxProfile,
  figures: FederalTaxFigures,
  modifiedAgi: number,
): number {
  const limit = getIraLimit(profile, figures);
  if (limit === 0) return 0;
  return phaseOutLimit(
    limit,
    figures.rothIraPhaseOut[toFederalFilingKey(profile.filingStatus)],
    modifiedAgi,
  );
}

export interface WorkplaceDeferralLimit {
  /** The most the employee may put in, which cannot exceed wages. */
  total: number;
  /** The part that may be put in before tax. */
  beforeTax: number;
  catchUp: number;
}

/**
 * 401(k) limit for the employee's own money. From 2026 a high earner's catch-up
 * must be Roth, so it saves no tax this year. The rule looks at last year's
 * wages from the same employer, which are not on file, so this year's are used.
 */
export function getWorkplaceDeferralLimit(
  profile: TaxProfile,
  { limits }: FederalTaxFigures,
): WorkplaceDeferralLimit {
  const { w2Income, age = 0 } = profile;
  const usesHigherCatchUp = age >= 60 && age <= 63;
  const catchUp = !isAtLeast(profile, CATCH_UP_AGE)
    ? 0
    : usesHigherCatchUp
      ? limits.traditional401kCatchUp60To63
      : limits.traditional401kCatchUp;
  const mustBeRoth =
    limits.rothCatchUpWageThreshold !== null &&
    w2Income > limits.rothCatchUpWageThreshold;
  const beforeTaxLimit = limits.traditional401k + (mustBeRoth ? 0 : catchUp);
  return {
    total: Math.min(limits.traditional401k + catchUp, w2Income),
    beforeTax: Math.min(beforeTaxLimit, w2Income),
    catchUp,
  };
}

export function getRothCatchUpNote(
  profile: TaxProfile,
  figures: FederalTaxFigures,
): string | null {
  const { total, beforeTax } = getWorkplaceDeferralLimit(profile, figures);
  const { rothCatchUpWageThreshold: threshold } = figures.limits;
  return threshold !== null && total > beforeTax
    ? `If this employer paid you more than ${usd(threshold)} last year, your catch-up must be Roth. It saves no tax this year, so it is not in the saving shown.`
    : null;
}

export function getHsaCatchUp(profile: TaxProfile, catchUp: number): number {
  return isAtLeast(profile, HSA_CATCH_UP_AGE) ? catchUp : 0;
}

/**
 * Self-only limit. Family cover means the plan covers at least one other
 * person. Being married or having a child does not show that, and the profile
 * does not record it, so the lower limit is used and the copy says so.
 */
export function getHsaLimit(
  profile: TaxProfile,
  { limits }: FederalTaxFigures,
): number {
  return limits.hsaIndividual + getHsaCatchUp(profile, limits.hsaCatchUp);
}

export function getHsaCoverageNote(
  profile: TaxProfile,
  { limits }: FederalTaxFigures,
): string {
  const family = limits.hsaFamily + getHsaCatchUp(profile, limits.hsaCatchUp);
  return `This uses the limit for a plan that covers only you. If your plan covers anyone else, the limit is ${usd(family)}.`;
}
